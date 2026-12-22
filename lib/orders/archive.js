// Chỉ truy vấn các phiên đã có dòng đơn. Không dùng store.open vì open có thể tạo phòng.
const summary = `SELECT r.room_id AS "roomId", r.created_at AS "createdAt",
  EXISTS(SELECT 1 FROM draft_history h WHERE h.scope=r.scope AND h.op='end') AS ended,
  COUNT(DISTINCT l.customer) FILTER(WHERE l.active)::integer AS customers,
  COALESCE(SUM(l.quantity) FILTER(WHERE l.active),0) AS items,
  COALESCE(SUM(l.quantity::bigint * l.price) FILTER(WHERE l.active),0) AS value
  FROM draft_rooms r JOIN draft_lines l ON l.scope=r.scope WHERE r.channel=$1`;
const group = ' GROUP BY r.scope,r.room_id,r.created_at ORDER BY r.created_at DESC,r.room_id DESC';

function info({ roomId,createdAt,ended,customers,items,value }) {
  return { roomId,createdAt,ended,totals:{ customers,orders:customers,items:Number(items),value:Number(value) } };
}

export function archiveReader(db) {
  return {
    listRooms(channel) {
      return db.transaction(async tx => {
        const result = await tx.query(summary + group,[channel]);
        return result.rows.map(info);
      },true);
    },
    readRoom({ channel,roomId }) {
      return db.transaction(async tx => {
        const args = [channel,roomId];
        const { rows:[room] } = await tx.query(summary + ' AND r.room_id=$2' + group,args);
        if (!room) return null;
        const { rows } = await tx.query(`SELECT c.number,c.nickname,c.username,l.name,l.sku,l.quantity,l.price,l.active
          FROM draft_rooms r JOIN draft_customers c USING(scope) JOIN draft_lines l USING(scope,customer)
          WHERE r.channel=$1 AND r.room_id=$2 ORDER BY c.number,l.id`,args);
        const orders = new Map();
        for (const {number,nickname,username,...line} of rows) {
          if (!orders.has(number)) orders.set(number,{number,nickname,username,total:0,lines:[]});
          const order = orders.get(number);
          order.lines.push(line);
          if (line.active) order.total += line.quantity * line.price;
        }
        return { ...info(room),orders:[...orders.values()] };
      },true);
    }
  };
}
