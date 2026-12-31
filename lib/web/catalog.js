import { check, integer, text } from '../orders/validation.js';

const art = { A01:'rose', N01:'butter', Y01:'sky', V01:'mint', A02:'sky', T01:'mint', V02:'rose', A03:'butter' };
const knownArt = value => Object.hasOwn(art, value);
export const policyFields=['contact','delivery','returns','privacy'];
export const policyRequired=ctx=>!ctx.practice && !ctx.acceptance && ctx.shopUrl?.startsWith('https://');
export const catalogOnly=ctx=>ctx.env?.SHOP_CATALOG_ONLY==='1';
function readPolicy(data) {
  check(data && typeof data==='object' && !Array.isArray(data) && Object.keys(data).every(k=>policyFields.includes(k)),
    'WEB_SETTINGS','Kiểm tra thông tin liên hệ và chính sách của cửa hàng.');
  return Object.fromEntries(policyFields.map(key=>[key,text(data[key]??'',1000)]));
}
const weight = value => Number.isFinite(value) && value >= 0.5 && value <= 120 && Number.isInteger(value*10);
const unique = (list, name, max) => {
  check(Array.isArray(list) && list.length <= max && list.every(p=>p && typeof p[name]==='string')
    && new Set(list.map(p=>p[name])).size === list.length, 'WEB_SKU', 'Thiếu hoặc trùng mã trong danh mục.');
};

export function imageValue(value) {
  if (!value) return '';
  // Images are resized on the owner's device. No HTML, SVG, URL or remote fetches.
  const parts = typeof value === 'string' && value.length <= 92160 &&
    /^data:image\/(jpeg|webp|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  const bytes = parts && Buffer.from(parts[2],'base64');
  check(bytes && bytes.length > 24 && bytes.toString('base64') === parts[2] &&
    ({jpeg:bytes.subarray(0,3).toString('hex') === 'ffd8ff',
      png:bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a',
      webp:bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP'})[parts[1]],
    'WEB_IMAGE','Chọn ảnh JPG, PNG hoặc WebP dung lượng nhỏ.');
  return value;
}

export async function saveCatalog(q,channel,data,ctx) {
  const products = data.products ?? [];
  const name = text(data.name,72,true);
  check(typeof data.enabled === 'boolean','WEB_SETTINGS','Chọn bật hoặc tắt cửa hàng.');
  check(!data.enabled || !catalogOnly(ctx),'WEB_CLOSED','Website đang ở chế độ chỉ xem. Chưa thể nhận đơn.');
  const [settings] = await q("SELECT version,to_jsonb(s)->'policy' AS policy FROM web_settings s WHERE channel=$1",[channel]);
  check((settings?.version ?? 0) === data.version,'WEB_STALE','Cài đặt đã thay đổi ở tab khác. Hãy tải lại trước khi lưu.');
  const policy=readPolicy(data.policy??settings?.policy??{});
  if (data.enabled && policyRequired(ctx)) check(policyFields.every(key=>policy[key]),'WEB_SETTINGS',
    'Bổ sung liên hệ, giao hàng, đổi trả và cách sử dụng thông tin khách trước khi nhận đơn qua Internet.');
  unique(products,'code',500);
  const version = data.version + 1;
  await q(`INSERT INTO web_settings(channel,version,name,enabled) VALUES($1,$2,$3,$4)
    ON CONFLICT(channel) DO UPDATE SET version=excluded.version, name=excluded.name,
    enabled=excluded.enabled,updated_at=clock_timestamp()`,[channel,version,name,data.enabled]);
  if (data.policy!==undefined) await q('UPDATE web_settings SET policy=$2 WHERE channel=$1',[channel,JSON.stringify(policy)]);
  await saveProducts(q,channel,products);
  return {version};
}

export async function saveProducts(q,channel,products) {
  for (const product of products) {
    const {code,variants}=product;
    unique(variants,'sku',500);
    const rows = await q('SELECT sku,color,size FROM draft_variants WHERE channel=$1 AND code=$2',[channel,code]);
    const bySku = new Map(rows.map(row=>[row.sku,row]));
    check(rows.length,'WEB_SKU','Không tìm thấy mẫu trong danh mục của shop.');
    const content = {
      category:text(product.category ?? '',40) || 'Khác',
      description:text(product.description ?? '',1200),
      chart:text(product.chart ?? '',1400),
      image:imageValue(product.image),
      art:knownArt(product.art) ? product.art : knownArt(code) ? code : '',
      variants:variants.map(v=>{
        const row=bySku.get(v.sku);
        check(row && typeof v.enabled==='boolean','WEB_SKU','Kiểm tra đúng SKU của mẫu và trạng thái mở bán.');
        const min=v.min ?? null, max=v.max ?? null;
        check((min===null && max===null) || (weight(min) && weight(max) && min<=max),
          'WEB_SIZE','Cần nhập đủ khoảng cân nặng hợp lệ theo từng SKU hoặc để trống cả hai.');
        return {...row, enabled:v.enabled, min, max, price:v.price==null ? null : integer(v.price)};
      })
    };
    await q(`INSERT INTO web_listings(channel,code,content) VALUES($1,$2,$3)
      ON CONFLICT(channel,code) DO UPDATE SET content=excluded.content`,[channel,code,JSON.stringify(content)]);
  }
}

export async function catalog(q,ctx,mode,selection) {
  const {channel,practice,acceptance}=ctx;
  const [settings] = await q("SELECT name,enabled,version,to_jsonb(s)->'policy' AS policy FROM web_settings s WHERE channel=$1",[channel]);
  const {name='Cửa hàng',enabled:active=false,version=0,policy}=settings ?? {};
  const ready=!policyRequired(ctx) || policyFields.every(key=>policy?.[key]?.trim());
  const browse=catalogOnly(ctx);
  const enabled=active && ready && !browse;
  const result = {name,enabled,practice:!!practice,acceptance:!!acceptance,products:[]};
  if (browse) result.catalogOnly=true;
  const owner=mode==='owner';
  if (owner || (mode==='web' && !browse)) result.policy=policy??{};
  if (owner) Object.assign(result,{version,policyRequired:!!policyRequired(ctx),needsPolicy:!ready});
  if (mode==='web' && !enabled && !browse) return result;
  const listings = selection
    ? await q(`SELECT code,content-'image' AS content FROM web_listings
        WHERE channel=$1 AND code IN (SELECT code FROM draft_variants WHERE channel=$1 AND sku=ANY($2::text[]))`,[channel,selection])
    : await q('SELECT code,content FROM web_listings WHERE channel=$1 ORDER BY code',[channel]);
  const byCode = new Map(listings.map(r=>[r.code,r.content]));
  const rows = await q(`SELECT p.code,p.name,v.sku,v.color,v.size,v.price,v.active,
      CASE WHEN s.started_at IS NOT NULL THEN b.good-b.held END AS stock
    FROM draft_products p JOIN draft_variants v USING(channel,code)
    LEFT JOIN stock_settings s ON s.channel=v.channel
    LEFT JOIN stock_balances b ON b.channel=v.channel AND b.sku=v.sku AND b.code=v.code AND b.size=v.size AND b.color=v.color
    WHERE p.channel=$1 AND ($2::text[] IS NULL OR v.sku=ANY($2::text[]))
    ORDER BY p.code,v.color,length(v.size),v.size,v.sku`,[channel,selection ?? null]);
  const groups = new Map();
  for (const row of rows) {
    const {code,name,sku,color,size,active,stock}=row;
    const listing=byCode.get(code);
    // A renamed/reused SKU may not inherit an earlier variant's online price or measurements.
    const item=listing?.variants.find(v=>v.sku===sku && v.color===color && v.size===size);
    if (!owner && (!active || (mode==='web' && !item?.enabled))) continue;
    if (!groups.has(code)) {
      const illustration=practice||acceptance ? listing?.art || (knownArt(code)?code:'') : '';
      const product={code,name,group:listing?.category || 'Khác',detail:listing?.description || '',
        chart:listing?.chart || '',image:listing?.image || '',art:illustration,
        tone:art[illustration] || 'sky', variants:[]};
      groups.set(code,product);
      result.products.push(product);
    }
    const v={sku,color,size,stock,price:item?.price ?? row.price,min:item?.min ?? null,max:item?.max ?? null};
    if (owner) Object.assign(v,{basePrice:row.price,webPrice:item?.price ?? null,active,enabled:!!item?.enabled});
    if (mode==='zalo') v.published=!!((enabled || browse) && item?.enabled);
    groups.get(code).variants.push(v);
  }
  return result;
}
