import { createHash } from 'node:crypto';
import { analyze, quickLines } from '../../public/groups.js';
import { describe, shopPrice } from '../../public/rules.js';
import { sameSelection } from '../../public/selection.js';
import { archiveReader } from './archive.js';

export const scopeOf = ({ channel, roomId }) => channel + ':' + roomId;

export { OrderError } from './validation.js';
import { catalogFor,check,text,integer } from './validation.js';
import { managedStore } from './managed.js';

function codeOf(value) {
  const code = text(value, 40, true).toUpperCase();
  check(/^[\p{L}0-9._-]+$/u.test(code), 'CODE', 'Mã không được chứa khoảng trắng hoặc ký tự đặc biệt.');
  return code;
}
function adjusted(data, base) {
  const price = integer(data.price);
  if (base !== null && price !== base) {
    check(data.confirmPrice === true && data.reason?.trim?.(), 'PRICE', 'Giá đã khác giá shop. Xác nhận và ghi lý do điều chỉnh.');
    return text(data.reason, 160, true);
  }
  return '';
}
const linesSQL = 'SELECT id,customer,event_key AS key,sku,name,quantity,base_price AS "basePrice",price,reason,active,changed_at AS "changedAt" FROM draft_lines WHERE scope=$1';

async function snapshot(q, room) {
  const { channel, scope, thousands, revision } = room;
  const catalog = await catalogFor(q, channel, scope);
  const orders = await q('SELECT customer,number,nickname,username,d.version,m.status AS managed FROM draft_customers JOIN draft_orders d USING(scope,customer) LEFT JOIN managed_orders m USING(scope,customer) WHERE scope=$1 ORDER BY number', [scope]);
  const byCustomer = new Map(orders.map(o => [o.customer, Object.assign(o, { lines: [], total: 0 })]));
  const totals = { customers: 0, orders: 0, items: 0, value: 0 };
  for (const line of await q(linesSQL + ' ORDER BY id', [scope])) {
    const order = byCustomer.get(line.customer);
    order.lines.push(line);
    if (!line.active) continue;
    order.total += line.price * line.quantity;
    totals.value += line.price * line.quantity;
    totals.items += line.quantity;
  }
  totals.customers = totals.orders = orders.filter(o => o.total > 0).length;
  const history = await q('SELECT op,customer,detail,created_at AS at FROM draft_history WHERE scope=$1 ORDER BY revision DESC LIMIT 80', [scope]);
  const events = await q('SELECT event_key AS key,customer,comment FROM draft_events WHERE scope=$1', [scope]);
  return { scope, revision, thousands, catalog, orders, totals, history, events, ended:room.ended };
}

async function changeCatalog(q, room, op, data) {
  const { channel, scope } = room;
  if (op === 'settings') {
    check(typeof data.thousands === 'boolean');
    await q('UPDATE draft_rooms SET thousands=$2 WHERE scope=$1', [scope, data.thousands]);
    return { thousands: data.thousands };
  }
  const sku = codeOf(data.sku);
  if (op === 'price') {
    check((await q('SELECT sku FROM draft_variants WHERE channel=$1 AND sku=$2', [channel,sku])).length);
    if (data.price === null) await q('DELETE FROM draft_prices WHERE scope=$1 AND sku=$2', [scope,sku]);
    else await q('INSERT INTO draft_prices VALUES($1,$2,$3) ON CONFLICT(scope,sku) DO UPDATE SET price=excluded.price', [scope,sku,integer(data.price)]);
    return { sku, price: data.price };
  }
  const code = codeOf(data.code);
  check(typeof data.active === 'boolean' && Array.isArray(data.aliases) && data.aliases.length <= 20);
  const aliases = data.aliases.map(a => text(a, 60, true));
  await q('INSERT INTO draft_products VALUES($1,$2,$3,$4) ON CONFLICT(channel,code) DO UPDATE SET name=excluded.name,aliases=excluded.aliases',
    [channel,code,text(data.name,100,true),JSON.stringify(aliases)]);
  const oldSku = data.oldSku && codeOf(data.oldSku);
  // Khóa kênh ở đầu giao dịch cũng bảo vệ khi hai phiên cùng đổi SKU.
  if (oldSku) {
    check((await q('SELECT 1 FROM draft_variants WHERE channel=$1 AND sku=$2',[channel,oldSku])).length,
      'STALE','Mã gốc đã được thay đổi ở tab khác. Hãy mở lại danh mục.');
  } else if (data.creating === true) {
    check(!(await q('SELECT 1 FROM draft_variants WHERE channel=$1 AND sku=$2',[channel,sku])).length,
      'SKU','Mã SKU đã tồn tại. Chọn biến thể trong danh sách để sửa.');
  }
  if (oldSku && oldSku !== sku) {
    const used = await q(`SELECT 1 FROM draft_lines l JOIN draft_rooms r USING(scope) WHERE r.channel=$1 AND l.sku=$2
      UNION ALL SELECT 1 FROM managed_lines l JOIN draft_rooms r USING(scope) WHERE r.channel=$1 AND l.sku=$2 LIMIT 1`,[channel,oldSku]);
    check(!used.length,'SKU_IN_USE','SKU đã dùng trong đơn nháp. Giữ nguyên mã để sửa tên hoặc giá, kể cả khi dòng đã bị bỏ.');
    check(!(await q('SELECT 1 FROM draft_variants WHERE channel=$1 AND sku=$2', [channel,sku])).length, 'SKU', 'Mã SKU đã tồn tại.');
    await q('UPDATE draft_variants SET sku=$3 WHERE channel=$1 AND sku=$2', [channel,oldSku,sku]);
    await q('UPDATE draft_prices SET sku=$3 WHERE scope IN (SELECT scope FROM draft_rooms WHERE channel=$1) AND sku=$2', [channel,oldSku,sku]);
  }
  await q('INSERT INTO draft_variants(channel,sku,code,color,size,price,active) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(channel,sku) DO UPDATE SET code=excluded.code,color=excluded.color,size=excluded.size,price=excluded.price,active=excluded.active',
    [channel,sku,code,text(data.color,40),text(data.size,24),integer(data.price),data.active]);
  if (Object.hasOwn(data, 'livePrice')) await changeCatalog(q, room, 'price', { sku, price: data.livePrice });
  return { code, sku, price: data.price, livePrice: data.livePrice, active: data.active };
}

// Mỗi dòng nguồn phải xuất hiện đúng một lần hoặc được bỏ có xác nhận.
// Mã vị trí do phân tích lại bình luận sinh ra, không phụ thuộc SKU khách chọn.
function checkGroup(data,suggestion,catalog) {
  const slots=new Map(suggestion.lines.map(line=>[line.slot,line]));
  const decisions=[];
  const valid=(ok,message='Phiếu khác bình luận gốc. Kiểm tra lại từng món.')=>check(ok,'REVIEW',message);
  valid(Array.isArray(data.omitted??[]));
  for(const item of data.omitted??[]) {
    valid(item?.confirmed===true && slots.delete(item.slot));
    decisions.push({slot:item.slot,action:'omit',sku:suggestion.lines.find(line=>line.slot===item.slot).choice?.sku});
  }
  for(const item of data.lines) {
    valid(item && typeof item==='object');
    const {slot,action,sku,quantity,price,interpretation}=item;
    const variant=catalog.find(v=>v.active && v.sku===sku);
    if (action==='add') {
      valid(slot==null && item.confirmed===true && (variant || !sku));
    } else {
      const source=slots.get(slot);
      valid(source && slots.delete(slot));
      valid(action==='keep' || (action==='edit' && item.confirmed===true));
      valid(variant || (!sku && source.unknown),'Chọn SKU đang bán cho món đã nhận diện.');
      if (action==='keep') {
        valid(source.unknown || source.matches.some(v=>v.sku===sku),'Chọn đúng mẫu, màu và size hoặc bấm Sửa.');
        valid(source.missing.includes('quantity') || quantity===source.quantity);
        if (source.ambiguous) {
          valid(interpretation==='price' || (interpretation==='size' && variant.size===source.sizeToken),'Cần phân biệt giá và size.');
        }
        if (source.note && !source.unknown) valid(item.acceptNote===true,'Kiểm tra lại thông tin món hàng.');
      }
      valid(!interpretation || (source.ambiguous && ['price','size'].includes(interpretation)));
      const asked=source.ambiguous && interpretation==='price'?source.alternative:source.price;
      if (variant && asked!=null && asked!==shopPrice(variant)) {
        valid(item.acceptPrice===true,'Xác nhận chênh lệch giá của món này.');
      }
    }
    if (variant && price!==shopPrice(variant)) valid(action!=='keep','Bấm Sửa để thay đơn giá.');
    decisions.push({slot,action,sku,interpretation,more:item.more===true,acceptPrice:item.acceptPrice===true});
  }
  valid(slots.size===0,'Còn món chưa xử lý. Chỉ bỏ món sau khi xác nhận.');
  return decisions;
}

async function addLines(q, scope, customer, key, data, catalog, suggestion) {
  check(Array.isArray(data.lines) && data.lines.length > 0 && data.lines.length <= 20);
  const existing = await q(linesSQL + ' AND customer=$2 AND active', [scope,customer]);
  const saved = [];
  for (const item of data.lines) {
    const variant = item.sku && catalog.find(v => v.sku === item.sku && v.active);
    const mustSelect = !suggestion?.group && suggestion?.matches.length && (!saved.length || suggestion.intent === 'Nhiều món');
    check(variant || (!item.sku && !mustSelect), 'SKU', 'Cần chọn SKU đang bán và đúng màu, size.');
    if (mustSelect && suggestion.intent !== 'Nhiều món') {
      check(suggestion.matches.some(m => m.code === variant.code), 'SKU', 'Cần chọn biến thể đúng mẫu đã nhận diện.');
    }
    const name = variant ? describe(variant) : text(item.name, 120, true);
    const base = variant ? shopPrice(variant) : null;
    const reason = adjusted(item, base);
    const quantity = integer(item.quantity, 999);
    const same=l=>variant ? l.sku===variant.sku : !l.sku && l.name===name;
    const repeat=existing.some(same) || (suggestion?.group && saved.some(same));
    const confirmed=suggestion?.group ? data.reviewed===true && item.more===true : data.more===true;
    check(!repeat || confirmed, 'REPEAT', 'Khách đã có món này. Kiểm tra và chọn Mua thêm hoặc Bỏ qua.');
    const [line] = await q('INSERT INTO draft_lines(scope,customer,event_key,sku,name,quantity,base_price,price,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
      [scope, customer, key, variant?.sku ?? null, name, quantity, base, item.price, reason]);
    saved.push({ ...line, sku:variant?.sku ?? null, name, quantity, base, price: item.price, reason });
  }
  return { lines: saved };
}

// Lịch sử lần lưu đầu giữ số lượng và giá gốc, kể cả khi dòng đã sửa, bỏ hoặc gắn SKU.
async function originalLines(q,scope,key) {
  const [saved] = await q(`SELECT h.detail FROM draft_history h
    JOIN draft_lines l ON h.scope=l.scope AND l.id=(h.detail->'lines'->0->>'id')::integer
    WHERE h.scope=$1 AND l.event_key=$2 AND h.op='save' LIMIT 1`,[scope,key]);
  const lines = saved?.detail.lines;
  if (lines?.every(line=>Object.hasOwn(line,'sku'))) return lines;
  // Đơn trước FIX-01 chỉ có SKU trong draft_lines. Hàng tạm ban đầu có base = null.
  const rows = await q(linesSQL + ' AND event_key=$2',[scope,key]);
  return lines?.map(l=>({...l,sku:l.base === null ? null : rows.find(r=>r.id===l.id)?.sku})) ?? rows;
}

async function ensureDraft(q,scope,customer) {
  const [locked]=await q("SELECT 1 FROM managed_orders WHERE scope=$1 AND customer=$2 AND status<>'draft'",[scope,customer]);
  check(!locked,'MANAGED','Đơn đã xác nhận hoặc hủy. Mở Quản lý đơn để kiểm tra và thêm món từ bình luận này.');
}

async function record(q, room, data, chat, catalog) {
  const { scope } = room;
  const { key } = data;
  check(chat && key === chat.key && (!chat.roomId || chat.roomId===room.room_id), 'SOURCE', 'Không tìm thấy bình luận gốc trong phiên này.');
  check(Array.isArray(data.lines) && data.lines.length>0 && data.lines.length<=20,'LINES','Cần từ 1 đến 20 dòng hàng.');
  if (chat.userId) check(!data.guest && (!data.customer || data.customer==='u:'+chat.userId),'CUSTOMER','Sai khách của bình luận.');
  if (!chat.userId) check(data.guest, 'CUSTOMER', 'Cần chọn khách đã có hoặc khách tạm mới.');
  const customer = chat.userId ? 'u:' + chat.userId : data.guest === 'new' ? 't:' + key : data.guest;
  const [prior] = await q('SELECT customer FROM draft_events WHERE scope=$1 AND event_key=$2', [scope,key]);
  if (prior) {
    check(prior.customer === customer && sameSelection(await originalLines(q,scope,key),data.lines),
      'SOURCE_CONFLICT','Đã chốt ở tab khác với lựa chọn khác. Hãy kiểm tra lại đơn gốc.');
    return { ...prior, duplicate: true };
  }
  await ensureDraft(q,scope,customer);
  const suggestion = analyze(chat.comment, { ...room, catalog });
  if (suggestion.reviewOnly) {
    check(data.reviewed === true && data.manual === true,'REVIEW','Cần xử lý ý định của khách trước khi chọn chốt tay.');
  }
  let decisions;
  if (data.reviewed !== true) {
    const expected=suggestion.quick && quickLines(suggestion);
    check(chat.userId && chat.messageId && expected && data.lines.length===expected.length
      && expected.every((line,i)=>line.sku===data.lines[i]?.sku && line.quantity===data.lines[i].quantity
        && line.price===data.lines[i].price), 'REVIEW', 'Cần kiểm tra thủ công trước khi lưu.');
  } else if (suggestion.group) decisions=checkGroup(data,suggestion,catalog);
  if (suggestion.ambiguous) check(['price','size'].includes(data.interpretation), 'AMBIGUOUS', 'Chọn ý nghĩa của con số trước khi lưu.');
  const [old] = await q('SELECT number FROM draft_customers WHERE scope=$1 AND customer=$2', [scope,customer]);
  if (!old) {
    check(chat.userId || data.guest === 'new', 'CUSTOMER', 'Không tìm thấy khách đã chọn.');
    const [numbers] = await q('SELECT COALESCE(MAX(number),0)+1 AS next FROM draft_customers WHERE scope=$1', [scope]);
    let number = chat.number || numbers.next;
    if ((await q('SELECT 1 FROM draft_customers WHERE scope=$1 AND number=$2', [scope,number])).length) number = numbers.next;
    await q('INSERT INTO draft_customers VALUES($1,$2,$3,$4,$5)', [scope,customer,number,chat.nickname || '',chat.username || '']);
    await q('INSERT INTO draft_orders(scope,customer) VALUES($1,$2)', [scope,customer]);
  }
  await q('INSERT INTO draft_events VALUES($1,$2,$3,$4,$5)', [scope,key,customer,chat.comment,chat.receivedAt]);
  const detail = await addLines(q,scope,customer,key,data,catalog,suggestion);
  return { customer, detail: { ...detail, decisions, interpretation: data.interpretation || null } };
}

async function modify(q, room, op, data, catalog) {
  const { scope } = room;
  const [line] = await q(linesSQL + ' AND id=$2', [scope,integer(data.lineId,2147483647)]);
  check(line, 'LINE', 'Dòng không thuộc phiên này.');
  const { customer, id } = line;
  await ensureDraft(q,scope,customer);
  const [order] = await q('SELECT version FROM draft_orders WHERE scope=$1 AND customer=$2', [scope, customer]);
  check(data.version === order.version, 'STALE', 'Đơn đã thay đổi ở tab khác. Xem lại trước khi sửa.');
  const detail = { id, name: line.name, before: { quantity: line.quantity, price: line.price, active: line.active } };
  if (op === 'edit') {
    check(line.active);
    const reason = adjusted(data, line.price);
    await q("UPDATE draft_lines SET price=$2,quantity=$3,reason=CASE WHEN $4='' THEN reason ELSE $4 END,changed_at=now() WHERE id=$1",
      [id,data.price,integer(data.quantity,999),reason]);
    Object.assign(detail, { quantity: data.quantity, price: data.price, reason });
  } else if (op === 'append') {
    check(data.reviewed === true);
    Object.assign(detail, await addLines(q,scope,customer,line.key,data,catalog));
  } else {
    check(data.confirmed === true, 'CONFIRM', 'Cần xác nhận trước khi thay đổi.');
    if (op === 'attach') {
      const variant = catalog.find(v => v.sku === data.sku && v.active);
      check(!line.sku && variant && line.active);
      await q('UPDATE draft_lines SET sku=$2,name=$3,changed_at=now() WHERE id=$1', [id,variant.sku,describe(variant)]);
      detail.sku = variant.sku;
    } else {
      check(['remove','restore'].includes(op) && line.active === (op === 'remove'));
      await q('UPDATE draft_lines SET active=$2,changed_at=now() WHERE id=$1', [id,op === 'restore']);
    }
  }
  return { customer, detail };
}

// Khóa cùng shop trước khi đọc giá, rồi khóa phiên. Mọi thay đổi đều theo cùng thứ tự.
// Các dòng thêm độc lập được nối vào đơn mới nhất. Sửa dòng phải khớp phiên bản đã xem.
export function createStore(db) {
  function transaction(context, task) {
    const { channel, roomId } = context;
    const scope = scopeOf(context);
    return db.transaction(async tx => {
      const q = async (sql, args) => (await tx.query(sql, args)).rows;
      await q('INSERT INTO draft_shops VALUES($1) ON CONFLICT DO NOTHING', [channel]);
      await q('SELECT channel FROM draft_shops WHERE channel=$1 FOR UPDATE', [channel]);
      await q('INSERT INTO draft_rooms(scope,channel,room_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [scope,channel,roomId]);
      const [room] = await q('SELECT * FROM draft_rooms WHERE scope=$1 FOR UPDATE', [scope]);
      room.ended = !!(await q("SELECT 1 FROM draft_history WHERE scope=$1 AND op='end' LIMIT 1",[scope])).length;
      return task(q, room);
    });
  }
  return {
    ...archiveReader(db),
    ...managedStore(db),
    open: context => transaction(context, snapshot),
    // Chỉ adapter báo kết thúc mới được đóng phiên. Ngắt tab và mất mạng vẫn có thể nối lại.
    finish: context => transaction(context,async (q,room) => {
      if (room.ended) return;
      await q('UPDATE draft_rooms SET revision=revision+1 WHERE scope=$1',[room.scope]);
      await q("INSERT INTO draft_history(scope,revision,op,detail) VALUES($1,$2,'end','{}')",[room.scope,room.revision+1]);
    }),
    write(context, request, chat, valid = () => true) {
      const { id, op, data } = request;
      check(typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) && data && typeof data === 'object');
      const ordered = (_,v) => v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v;
      const digest = replacer => createHash('sha256').update(JSON.stringify([op,data],replacer)).digest('hex');
      const fingerprint = digest(ordered);
      return transaction(context, async (q, room) => {
        const { scope, channel } = room;
        const verify = () => check(valid(), 'SESSION', 'Phiên đã đổi. Không lưu vào phòng mới.');
        verify();
        const [old] = await q('SELECT answer,fingerprint FROM draft_requests WHERE scope=$1 AND request_id=$2', [scope,id]);
        if (old) {
          check(fingerprint === old.fingerprint || digest() === old.fingerprint, 'KEY_CONFLICT', 'Mã yêu cầu đã dùng với nội dung khác.');
          return old.answer;
        }
        check(!room.ended,'ENDED','Phiên đã kết thúc. Chỉ có thể xem lại đơn.');
        let result;
        if (['catalog','price','settings'].includes(op)) {
          result = { detail: await changeCatalog(q,room,op,data) };
        } else {
          const catalog = await catalogFor(q,channel,scope);
          result = op === 'save' ? await record(q,room,data,chat,catalog) : await modify(q,room,op,data,catalog);
        }
        const { customer, detail, duplicate } = result;
        const answer = { customer: customer ?? null, duplicate: !!duplicate };
        if (!duplicate) {
          if (customer) await q('UPDATE draft_orders SET version=version+1 WHERE scope=$1 AND customer=$2', [scope,customer]);
          await q('UPDATE draft_rooms SET revision=revision+1 WHERE scope=$1', [scope]);
          await q('INSERT INTO draft_history(scope,revision,op,customer,detail) VALUES($1,$2,$3,$4,$5)',
            [scope,room.revision+1,op,customer ?? null,JSON.stringify(detail)]);
        }
        await q('INSERT INTO draft_requests(scope,request_id,fingerprint,answer) VALUES($1,$2,$3,$4)',
          [scope,id,fingerprint,JSON.stringify(answer)]);
        verify();
        return answer;
      });
    }
  };
}
