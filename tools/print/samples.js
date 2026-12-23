// Tạo ảnh từ cùng đơn thực hành trong RAM, không kết nối PostgreSQL hoặc máy in.
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {testPractice} from '../../tests/engine.js';
import {rowsFor} from '../../lib/print/bill.js';
import {renderSample} from '../../lib/print/windows.js';

const dir=new URL('../../docs/Mau_bill_PRINT_02/',import.meta.url);
const app=await testPractice();
try {
  const {roomId}=await app.scenario();
  const context={channel:'shop_tap',roomId},customer='u:11';
  async function change(op,data){
    const {version,draftVersion}=await app.store.managedDetail(context,customer);
    return app.store.manage(context,{id:randomUUID(),customer,version,draftVersion,op,data});
  }
  const bill=result=>app.store.slip(context,customer,result.version,false,true);
  await change('contact',{phone:'0900000011',recipient:'Khách thử',address:'Địa chỉ thử'});
  const auto=await bill(await change('confirm',{verified:true}));
  const reprint=await bill(await change('receive',{amount:50000,verified:true,method:'bank',
    reference:randomUUID(),occurredAt:new Date().toISOString(),account:'Quỹ mẫu'}));
  await mkdir(dir,{recursive:true});
  for(const paper of [58,80]){
    for(const [origin,data] of Object.entries({test:null,auto,reprint})){
      const rows=rowsFor(data,{practice:true,paper,origin});
      const image=await renderSample({paper,rows});
      const file=origin+'-'+paper+'.png';
      await writeFile(new URL(file,dir),image);
      console.log('docs/Mau_bill_PRINT_02/'+file);
    }
  }
} finally {
  await app.close();
}
