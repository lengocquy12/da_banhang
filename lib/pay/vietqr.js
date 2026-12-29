// NAPAS QR Switching v1.5.2, phần IV, mục 6.3.3. Chỉ chuyển đến tài khoản.
// Đối chiếu mẫu ở tests/pay/ux-qr.test.js. Tất cả trường là ASCII.
function field(tag,value) {
  return tag+String(value.length).padStart(2,'0')+value;
}

function crc16(payload) {
  let crc=0xffff;
  for(const char of payload) {
    crc^=char.charCodeAt(0)<<8;
    for(let bit=0;bit<8;bit++)crc=((crc<<1)^(crc&0x8000?0x1021:0))&0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4,'0');
}

export function vietQR({bank,accountNumber,amount,description,bill}) {
  if(typeof bank!=='string' || !/^\d{6}$/.test(bank) ||
    typeof accountNumber!=='string' || !/^\d{6,19}$/.test(accountNumber) ||
    !Number.isSafeInteger(amount) || amount<=0 || amount>9999999999999 ||
    typeof description!=='string' || !/^[a-zA-Z0-9 ]{1,25}$/.test(description) ||
    bill!==undefined && (typeof bill!=='string' || !/^[a-zA-Z0-9]{1,25}$/.test(bill)))return null;
  const account=field('00',bank)+field('01',accountNumber);
  const recipient=field('00','A000000727')+field('01',account)+field('02','QRIBFTTA');
  const more=(bill?field('01',bill):'')+field('08',description);
  const payload='000201010212'+field('38',recipient)+'5303704'+field('54',String(amount))+
    '5802VN'+field('62',more)+'6304';
  return payload+crc16(payload);
}
