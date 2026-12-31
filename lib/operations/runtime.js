import {normalizeChannel} from '../../public/channel.js';
import {ConfigError,localOptions,postgresDatabase} from '../orders/database.js';
import {latest} from '../orders/migrations.js';
import {paymentStatus} from '../pay/provider.js';
import {publicOrigin} from '../web/edge.js';
import {policyFields} from '../web/catalog.js';
import {lastBackup} from './storage.js';

export function runtime(env,acceptance) {
  const target=acceptance?'acceptance':'live';
  const opts=localOptions(target,env);
  const shop=acceptance?'shop_nghiemthu':normalizeChannel(env.SHOP_TIKTOK_ID);
  if(!shop || !acceptance && (['shop_nghiemthu','shop_tap'].includes(shop)||shop.startsWith('tap_')))
    throw new ConfigError('Kiểm tra SHOP_TIKTOK_ID của shop trong .env.');
  const ownerId=acceptance?'910123':env.SHOP_OWNER_ID?.trim();
  if(ownerId && !/^[1-9]\d{0,20}$/.test(ownerId))throw new ConfigError('Cần ID số của chủ kênh LIVE.');
  if(target==='live' && (opts.database!==(env.SHOP_SALES_DATABASE||'da_banhang') ||
    /^da_banhang_phase[34]/i.test(opts.database)))throw new ConfigError('Sai đích bán. Xác minh PGDATABASE và SHOP_SALES_DATABASE.');
  const port=Number(acceptance?env.PRACTICE_PORT||3022:env.SHOP_MANAGER_PORT||3032);
  const publicPort=Number(env.SHOP_PORT||(acceptance?3023:3033));
  if(port===publicPort || [port,publicPort].some(p=>!Number.isInteger(p)||p<1||p>65535||p===opts.port))
    throw new ConfigError('Chọn hai cổng riêng cho quản lý và cửa hàng.');
  const proxy=acceptance?env.TRIAL_TRUSTED_PROXY:env.SHOP_TRUSTED_PROXY;
  const publicUrl=acceptance?env.TRIAL_PUBLIC_URL:env.SHOP_PUBLIC_URL;
  let origin;
  try {origin=publicOrigin(publicUrl,proxy)||'http://localhost:'+publicPort;}
  catch{throw new ConfigError('Kiểm tra tên miền HTTPS và IP máy chuyển tiếp của cửa hàng.');}
  const webEnabled=acceptance?env.TRIAL_WEB_ENABLED!=='0':env.SHOP_WEB_ENABLED==='1';
  const settings={SHOP_PUBLIC_URL:publicUrl,SHOP_TRUSTED_PROXY:proxy,SHOP_WEB_ENABLED:webEnabled?'1':'0'};
  if(!acceptance && env.SHOP_CATALOG_ONLY==='1') {
    if(env.PAYOS_ENABLED==='1' || env.PAYOS_RECONCILE==='1')
      throw new ConfigError('Không chạy payOS khi website ở chế độ chỉ xem.');
    settings.SHOP_CATALOG_ONLY='1';
  }
  if(!acceptance)for(const k of Object.keys(env))if(k.startsWith('PAYOS_'))settings[k]=env[k];
  return {acceptance,target,shop,ownerId,env:settings,port,publicPort,origin,webEnabled};
}

export async function verifiedDatabase(config,env) {
  const db=postgresDatabase(config.target,env);
  try {
    const info=await db.check();
    const opts=localOptions(config.target,env);
    if(info.migration!==latest || !/^17\./.test(info.pg_version) || info.schema!==opts.schema ||
       info.database_name!==opts.database || info.role_name!==opts.user)
      throw new ConfigError('Sai cơ sở dữ liệu, phiên bản hoặc quyền. Dừng ghi và chạy db:check đúng môi trường.');
    return db;
  } catch(e){await db.close();throw e;}
}

export function statusReader(db,config,env,health) {
  const {acceptance,shop,webEnabled,origin}=config;
  return async({store})=>{
    const meta=await db.check();
    if(meta.migration!==latest)throw new ConfigError('Kiểm tra lại migration và quyền trước khi dùng.');
    const row=await db.transaction(async tx=>(await tx.query(`SELECT
      (SELECT count(*)::int FROM shop_accounts WHERE channel=$1 AND role='owner' AND NOT locked) owners,
      EXISTS(SELECT 1 FROM stock_settings WHERE channel=$1) stock,
      EXISTS(SELECT 1 FROM finance_entries WHERE channel=$1 AND op='open') opening,
      (SELECT policy FROM web_settings WHERE channel=$1 AND enabled) policy`,[shop])).rows[0],true);
    const missing=!acceptance && origin.startsWith('https://') && !policyFields.every(k=>row.policy?.[k]?.trim());
    const browse=config.env.SHOP_CATALOG_ONLY==='1';
    row.web=!!row.policy && !missing && !browse;
    const printer=await store.printing.request({channel:shop},{op:'printers'}).catch(()=>({}));
    const device=printer.devices?.find(d=>!d.blocked && printer.config?.id===d.id && printer.config?.driver===d.driver);
    const pay=paymentStatus({db,channel:shop,practice:false,acceptance,shopUrl:origin+'/shop/',env:config.env});
    const backup=await lastBackup(env,config.target);
    Object.assign(health,{web:webEnabled&&row.web,live:acceptance||!!config.ownerId,pay:pay.issuing,
      print:!!(device && device.status==='ready' && printer.config?.enabled),backupAt:backup?.at??null});
    const items=[];
    const add=(title,ok,note)=>items.push({title,ok:!!ok,note});
    add('Dữ liệu',true,meta.database_name+' · '+meta.schema+' · PostgreSQL '+meta.pg_version+' · Đã kiểm tra quyền và phiên bản');
    add('Chủ shop',row.owners,row.owners?row.owners+' tài khoản chủ đang hoạt động':'Tạo chủ đầu tiên trên máy quản lý.');
    add('Kiểm kê',row.stock&&row.opening,!row.stock?'Kiểm đếm hàng trong Kho hàng.':!row.opening?'Xác nhận số đầu kỳ trong Tài chính.':'Đã mở kho và sổ vốn.');
    add('Máy in',health.print,health.print?device.name+' · '+printer.config.paper+' mm · Tự in khi xác nhận':
      'Chưa tự in. Kiểm tra hàng đợi, chọn đúng máy và khổ giấy trong Máy in bill.');
    add('TikTok LIVE',health.live,acceptance?'Bình luận mô phỏng tại máy':config.ownerId?
      'Đã đặt mã chủ kênh. Kiểm tra lại khi kết nối.':'Chỉ cho chốt khi TikTok trả về đúng chủ kênh. Chưa đặt ID số.');
    add('Cửa hàng',health.web,webEnabled?origin+'/shop/'+(browse?' · Chỉ xem sản phẩm, chưa nhận đơn.':row.web?'':missing?' · Cần điền thông tin và chính sách.':' · Kiểm tra mở bán trong Cửa hàng.'):'Kênh web tạm dừng. Vẫn có thể nhập Zalo.');
    add('Thanh toán',pay.receiving,pay.reason);
    add('Sao lưu',backup && Date.now()-Date.parse(backup.at)<86400000,backup?
      new Date(backup.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' · '+backup.bytes+' byte'+
      (backup.restoredAt?' · Đã thử phục hồi':' · Cần thử phục hồi'):'Chưa có bản sao thành công tại nơi đã cấu hình.');
    return {shop,items,ready:!!row.owners};
  };
}
