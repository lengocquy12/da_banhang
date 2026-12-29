import {previewReceipt} from './sources.js';
import {check,text,OrderError} from '../orders/validation.js';
import {document,digest,settings,stale,uuid,instant} from './ledger.js';
import {supplier,duration,open,receipt,adjust} from './supply.js';
import {expired,transport} from './orders.js';
import {history,stockView,reconcile} from './read.js';
import {variantKey} from '../../client/stock-sources.js';

const rows=tx=>async(sql,params=[])=>(await tx.query(sql,params)).rows;
export async function stockLock(q,channel) {
  await q('SELECT channel FROM draft_shops WHERE channel=$1 FOR UPDATE',[channel]);
}

// Cả ma trận dùng chung khóa shop, mã thao tác và giao dịch của phiếu kho.
// Không cho việc tạo thêm màu/size ghi đè tên, bí danh hoặc giá LIVE của mẫu.
async function addVariants(d,data,cfg,createSku) {
  const {q,channel}=d;
  const rows=data.variants===undefined?[data]:data.variants;
  check(Array.isArray(rows) && rows.length>0 && rows.length<=200,'LINES','Mỗi lần tạo từ 1 đến 200 SKU.');
  const code=text(data.code,40,true).toUpperCase();
  const [old]=await q('SELECT name,aliases FROM draft_products WHERE channel=$1 AND code=$2',[channel,code]);
  if(old)stale(old.name===text(data.name,100,true) && digest(old.aliases)===digest(data.aliases??[]));
  const groups=await q('SELECT color,size FROM draft_variants WHERE channel=$1 AND code=$2',[channel,code]);
  const used=new Set(groups.map(variantKey));
  const created=[];
  for(const row of rows) {
    check(row && typeof row==='object' && !Array.isArray(row));
    const color=text(row.color,40),size=text(row.size,24);
    const key=variantKey({color,size});
    check(!used.has(key),'VARIANT','Mẫu '+code+' đã có màu và size này. Kiểm tra lại ma trận.');
    used.add(key);
    const result=await createSku(q,{channel},'catalog',{code,sku:row.sku,color,size,
      name:data.name,aliases:data.aliases,price:row.price??data.price,active:data.active,creating:true});
    created.push(result.sku);
  }
  d.source=created.length===1?created[0]:code+' · '+created.length+' SKU';
  d.answer.created=created;
  if(data.countedEmpty===true) {
    check(cfg.startedAt,'CLOSED','Chốt số đếm lần đầu trong kiểm kê đầu kỳ.');
    d.reason='Đã kiểm đếm và xác nhận chưa có hàng cho các SKU mới';
    await d.lock(created);
    for(const sku of created)d.move(sku,{kind:'count',quantity:0},b=>{
      stale(b.good===null && b.version===0);
      b.good=0;
      b.goodValue=0;
    });
  }
}
export function stockStore(db,createSku) {
  const read=fn=>db.transaction(tx=>fn(rows(tx)),true);
  async function sweep(channel) {
    // Chỉ khóa shop khi có hạn tới, không đọc lịch sử bình luận.
    return db.transaction(async tx=>{
      const q=rows(tx);
      const [due]=await q(`SELECT 1 FROM stock_orders WHERE channel=$1 AND expires_at<=clock_timestamp() LIMIT 1`,[channel]);
      if(!due)return [];
      await stockLock(q,channel);
      return expired(q,channel);
    });
  }
  return {
    stockSweep:sweep,
    stockPreview:(channel,data)=>read(q=>previewReceipt(q,channel,data)),
    stockChanges:(channel,id)=>read(async q=>(await q('SELECT answer FROM stock_documents WHERE channel=$1 AND request_id=$2',[channel,id]))[0]?.answer.skus??[]),
    stockAvailability:(channel,skus)=>read(q=>q('SELECT sku,version AS "stockVersion",good-held AS available,true AS inventory FROM stock_balances WHERE channel=$1 AND sku=ANY($2::text[])',[channel,skus])),
    stockView:async channel=>{await sweep(channel);return read(q=>stockView(q,channel));},
    stockCheck:channel=>read(q=>reconcile(q,channel)),
    stockHistory:(channel,sku)=>read(q=>history(q,channel,text(sku,40,true))),
    async stockWrite(channel,request,valid=()=>true) {
      const {op,id,data}=request;
      check(uuid(id) && typeof op==='string' && data && typeof data==='object' && !Array.isArray(data));
      const verify=()=>check(valid(),'SESSION','Đã thay đổi quyền quản lý kho.');
      try {
        return await db.transaction(async tx=>{
          const q=rows(tx);
          verify();
          await q('INSERT INTO draft_shops VALUES($1) ON CONFLICT DO NOTHING',[channel]);
          await stockLock(q,channel);
          verify();
          const [old]=await q('SELECT number,fingerprint,answer FROM stock_documents WHERE channel=$1 AND request_id=$2',[channel,id]);
          if(old) {
            check(old.fingerprint===digest([op,data]),'KEY_CONFLICT','Mã thao tác đã dùng với nội dung khác.');
            return {...old.answer,number:old.number};
          }
          const cfg=await settings(q,channel);
          const due=cfg.startedAt?await expired(q,channel):[];
          const d=document(q,channel,request);
          if(op==='sku') await addVariants(d,data,cfg,createSku);
          else if(op==='supplier') await supplier(d,data);
          else if(op==='openingDraft'||op==='open') await open(d,data,cfg);
          else {
            check(cfg.startedAt,'CLOSED','Chưa khởi tạo kho. Hãy chốt kiểm kê đầu kỳ.');
            if(op==='policy') {
              stale(data.version===cfg.version);
              await q('UPDATE stock_settings SET version=version+1,minutes=$2 WHERE channel=$1',[channel,duration(data.minutes)]);
            } else if(op==='receipt'||op==='receiptDraft') await receipt(d,data,cfg);
            else if(op==='adjust') await adjust(d,data);
            else if(op==='delivery'||op==='parcel') {
              if(data.occurredAt) instant(data.occurredAt);
              await transport(d,data,cfg,op==='parcel');
            } else check(false,'OP','Thao tác kho không được hỗ trợ.');
          }
          if(due.length) d.answer.expired=due;
          const result=await d.finish();
          verify();
          return result;
        });
      } catch(e) {
        if(e.code==='23505') throw new OrderError('DUPLICATE','Trùng mã chứng từ hoặc biến thể đã có. Kiểm tra lịch sử trước khi thử lại.');
        throw e;
      }
    }
  };
}
