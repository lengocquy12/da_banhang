// Bộ gửi trong bộ nhớ cho test. Không mở máy in hay ghi nội dung ra log.
export function createSimulator({record=true}={}) {
  const calls=[],results=[];
  const device={id:'simulator',name:'Máy in mô phỏng',driver:'Giả lập',status:'ready',paper:null,simulated:true,blocked:false};
  return {
    device,calls,results,
    async list(){return {devices:[{...device}],message:'Mô phỏng · Chưa gửi máy in'};},
    async send(job) {
      if(record)calls.push(structuredClone(job));
      const next=results.shift();
      if(next instanceof Error)throw next;
      return next??{state:'simulated'};
    },
    async inspect(){return null;}
  };
}
