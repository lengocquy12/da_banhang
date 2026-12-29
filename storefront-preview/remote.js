// The customer server maps /shop/api.js to this adapter. No admin credentials or socket access.
const trial=new URL(location.href).searchParams.get('trial');
const suffix=trial?'?trial='+encodeURIComponent(trial):'';
const home=location.origin+'/shop/'+suffix;
async function request(op,data) {
  const response=await fetch('./api/'+op+suffix,{
    method:data?'POST':'GET',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12500),
    ...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  });
  const value=await response.json();
  if (!response.ok) {
    if (value.issues) return value;
    const error=new Error(value.error || 'Cửa hàng đang bận. Hãy thử lại.');
    error.retry=response.status>=500 || response.status===429;
    error.reprice=response.status===409 && /chính sách cọc|tạm dừng/i.test(error.message);
    throw error;
  }
  return value;
}
export function matchesSize(product,size,weight) {
  if (!size && !weight) return true;
  return product.variants.some(v=>v.stock>0 && (!size || size===v.size)
    && (!weight || (v.min!=null && v.min<=weight && v.max>=weight)));
}
export function makeLink(_base,lines) {
  const url=new URL(home);
  url.searchParams.set('zalo',lines.map(l=>l.sku+':'+l.qty).join(','));
  return url.href;
}
export function readLink(href,products) {
  const params=new URL(href).searchParams;
  params.delete('trial');
  const items=params.get('zalo')?.split(',');
  if (!items?.length || params.size!==1 || items.length>50) throw new Error('Liên kết không hợp lệ.');
  const variants=new Map(products.flatMap(p=>p.variants.map(v=>[v.sku,v])));
  return items.map(row=>{
    const [sku,amount,...extra]=row.split(':');
    const v=variants.get(sku);
    if (extra.length || !v || !/^[1-9]\d{0,2}$/.test(amount)) throw new Error('Có lựa chọn không hợp lệ hoặc đã ngừng bán.');
    variants.delete(sku);
    return {sku,qty:Number(amount),price:v.price};
  });
}
const wire=lines=>lines.map(({sku,qty,price})=>({sku,quantity:qty,price}));
export function createShop() {
  return {
    online:true,home,
    async readCatalog() {
      const {products,...info}=await request('catalog');
      this.info=info;
      return products;
    },
    checkCart:lines=>request('cart',{lines:wire(lines)}),
    async sendOrder({key,lines,recipient,policyRevision}) {
      const result=await request('order',{requestId:key,lines:wire(lines),policyRevision,
        contact:{recipient:recipient.name,phone:recipient.phone,address:recipient.address,note:recipient.note || ''}});
      return {...result,id:result.code,issues:result.issues || []};
    },
    status:token=>request('status',{token}),
    payment:token=>request('payment',{token})
  };
}
