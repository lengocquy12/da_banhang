import {openingMatch} from '../../client/stock-sources.js';
import {check,text,reason} from '../orders/validation.js';
import {key} from './ledger.js';
import {preview} from './cost.js';

async function debts(q,channel) {
  const [row]=await q("SELECT opening->'debts' AS debts FROM stock_settings WHERE channel=$1 AND started_at IS NOT NULL",[channel]);
  return row?.debts??[];
}

// Thực thi lại sau khi khóa shop, không tin bản xem trước hoặc dữ liệu từ tab khác.
export async function previewReceipt(q,channel,data) {
  const external=text(data.external??'',100);
  if(data.account)check(['bank','cash'].includes(data.account),'ACCOUNT','Chọn đúng quỹ trả tiền hàng.');
  if(data.accountName!=null)text(data.accountName,80);
  if(data.inboundPaid!=null)check(Number.isSafeInteger(data.inboundPaid) && data.inboundPaid>=0 &&
    data.inboundPaid<=(data.fee??0),'FEE','Phần phí trả riêng phải nằm trong phí mua chung.');
  if(external) {
    const [dup]=await q('SELECT number FROM stock_receipts WHERE channel=$1 AND supplier=$2 AND posted AND external_key=$3',
      [channel,data.supplier,key(external)]);
    check(!dup,'DUPLICATE','Đã nhập chứng từ này của nhà cung cấp tại phiếu '+dup?.number+'.');
    const [old]=await q('SELECT 1 FROM finance_entries WHERE channel=$1 AND reference_key=managed_transfer_key($2)',[channel,external]);
    check(!old,'DUPLICATE','Mã đã ghi thủ công trong sổ quỹ. Kiểm tra chứng từ trước khi nhập.');
  }
  const match=openingMatch(await debts(q,channel),data.supplier,external);
  const review=data.review;
  let opening=null;
  if(match.rows.length || review) {
    const message=match.exact?'Chứng từ đã ghi nợ đầu kỳ. Không nhập lại hàng đã đếm.':
      'Nguồn đầu kỳ chưa xác định. Hãy đối chiếu chứng từ và số đếm trước khi ghi.';
    check(match.rows.length && review?.confirmed===true && ['separate','late'].includes(review.kind),'OPENING_SOURCE',message);
    const explanation=reason(review);
    if(review.kind==='late') {
      const source=match.rows.find(d=>d.source===review.source);
      check(source && external,'OPENING_SOURCE','Chọn đúng khoản nợ đầu kỳ và nhập mã chứng từ thực nhận.');
      check(data.payable===0 && data.paid===0,'DEBT','Nợ đã ghi đầu kỳ. Phải trả thêm và đã trả thêm trên phiếu này cần cùng bằng 0.');
      opening={kind:'late',source:source.source,reason:explanation};
    } else {
      check(!match.exact,'OPENING_SOURCE',message);
      opening={kind:'separate',sources:match.rows.map(d=>d.source),reason:explanation};
    }
  }
  const result=preview(data);
  if(data.autoPayable===true) {
    const payable=opening?.kind==='late'?0:result.total-(data.inboundPaid??0);
    check(data.payable===payable,'DEBT','Số phải trả đã thay đổi. Kiểm tra lại tiền hàng và phí trả riêng.');
  }
  return {...result,...(opening?{opening}:{})};
}

// Đọc cả phiếu có từ trước bản sửa. Không ghi bù hoặc thay đổi số dư.
export async function sourceIssues(q,channel) {
  const opening=await debts(q,channel);
  if(!opening.length)return [];
  const receipts=await q('SELECT supplier,number,external_key,data,result FROM stock_receipts WHERE channel=$1 AND posted ORDER BY number',[channel]);
  const issues=[],linked=new Set();
  for(const {number,supplier,external_key:external,data,result} of receipts) {
    const match=openingMatch(opening,supplier,data.external??'');
    const review=result.opening;
    const source=match.rows.find(d=>d.source===review?.source);
    if(review?.kind==='late' && source && data.paid===0 && data.payable===0) {
      const id=JSON.stringify([supplier,key(source.source)]);
      if(!linked.has(id)) {linked.add(id);continue;}
    }
    if(match.exact || (match.rows.length && review?.kind!=='separate')) {
      issues.push('PN'+number+' · '+supplier+' · '+(external||'chưa có mã')+' · '+
        (match.exact?'Trùng nguồn đầu kỳ':'Cần đối chiếu nguồn đầu kỳ')+' '+match.rows.map(d=>d.source).join(', ')+
        '. Kiểm tra hàng và nợ, chỉ điều chỉnh có tham chiếu sau đối chiếu.');
    }
  }
  return issues;
}
