import { readFileSync } from 'node:fs';
import pg from 'pg';

export const migrations = ['001_drafts','002_managed','003_transfer_keys'].map(file => ({
  version:file.slice(0,3), sql:readFileSync(new URL('../../migrations/'+file+'.sql',import.meta.url),'utf8')
}));
export const latest = migrations.at(-1).version;

// Cấu trúc dùng chung cho lệnh cấp quyền và kiểm tra bằng chính role ứng dụng.
const layout = {
  draft_migrations:'version applied_at',
  draft_shops:'channel',
  draft_rooms:'scope channel room_id thousands revision created_at',
  draft_products:'channel code name aliases',
  draft_variants:'channel sku code color size price active',
  draft_prices:'scope sku price',
  draft_customers:'scope customer number nickname username',
  draft_orders:'scope customer version',
  draft_events:'scope event_key customer comment received_at',
  draft_lines:'id scope customer event_key sku name quantity base_price price reason active changed_at',
  draft_requests:'scope request_id fingerprint answer created_at',
  draft_history:'scope revision op customer detail created_at',
  managed_orders:'id channel scope customer draft_version version status stage packing_note',
  managed_contacts:'order_id version recipient phone address note',
  managed_sources:'scope customer event_key comment',
  managed_lines:'order_id version position scope customer event_key draft_line sku name color size quantity price',
  managed_payments:'id channel order_id version direction amount occurred_at recorded_at method account reference receipt_id reason account_key reference_key',
  managed_slips:'order_id version snapshot created_at',
  managed_journal:'order_id channel version request_id fingerprint op reason fields answer recorded_at'
};
const mutable = ['draft_shops','draft_rooms','draft_products','draft_variants','draft_prices','draft_orders','draft_lines','managed_orders'];
const sequences = ['draft_lines_id_seq','managed_orders_id_seq','managed_payments_id_seq'];
const tables = Object.keys(layout);
const rights = name => ['SELECT',...(name==='draft_migrations'?[]:['INSERT']),
  ...(mutable.includes(name)?['UPDATE']:[]),...(name==='draft_prices'?['DELETE']:[])];

export async function grantApplication(client, role) {
  const user = pg.escapeIdentifier(role);
  for (const table of tables) {
    await client.query(`REVOKE ALL ON ${table} FROM ${user};
      GRANT ${rights(table).join(',')} ON ${table} TO ${user}`);
  }
  await client.query(`REVOKE ALL ON FUNCTION managed_transfer_key(text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION managed_transfer_key(text) TO ${user}`);
  const names = sequences.join(',');
  await client.query(`REVOKE ALL ON SEQUENCE ${names} FROM ${user};
    GRANT SELECT, USAGE ON SEQUENCE ${names} TO ${user}`);
}

export async function migrationStatus(client, schema, user) {
  const q = async (sql,params) => (await client.query(sql,params)).rows;
  const found = await q(`SELECT c.relname AS name,
    ARRAY(SELECT a.attname::text FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS cols,
    ARRAY(SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p
      WHERE has_table_privilege($2,c.oid,p)) AS rights,
    EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=c.oid AND contype='p') AS pk,
    (SELECT count(*)::int FROM pg_constraint WHERE conrelid=c.oid AND contype='f' AND convalidated) AS fks
    FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
    WHERE n.nspname=$1 AND c.relkind='r' AND c.relname=ANY($3)`,[schema,user,tables]);
  if (!found.some(r=>r.name==='draft_migrations')) return 'chưa chạy';
  const versions = await q('SELECT version FROM '+pg.escapeIdentifier(schema)+'.draft_migrations ORDER BY version');
  const incomplete = 'chưa đầy đủ';
  if (versions.length===1 && versions[0].version===1) return '001';
  if (versions.map(v=>v.version).join()==='1,2') return '002';
  if (versions.map(v=>v.version).join()!==migrations.map(m=>Number(m.version)).join()) return incomplete;
  const keys = {draft_lines:1,draft_orders:1,draft_events:1,managed_orders:2,managed_lines:4,
    managed_contacts:1,managed_payments:3,managed_slips:1,managed_sources:1,managed_journal:1};
  for (const table of tables) {
    const row = found.find(r=>r.name===table);
    if (!row?.pk || row.fks < (keys[table]??0) || layout[table].split(' ').some(c=>!row.cols.includes(c)) ||
        row.rights.join()!==rights(table).join()) return incomplete;
  }
  const seq = await q(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
    WHERE n.nspname=$1 AND c.relkind='S' AND c.relname=ANY($3) AND has_sequence_privilege($2,c.oid,'USAGE')
    AND has_sequence_privilege($2,c.oid,'SELECT') AND NOT has_sequence_privilege($2,c.oid,'UPDATE')`,[schema,user,sequences]);
  const [{valid}] = await q(`SELECT
    (SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname=$1 AND i.indisunique AND i.indisvalid AND c.relname IN ('managed_transfer','managed_receipt',
       'managed_orders_scope_customer_key','managed_journal_channel_request_id_key'))=4
    AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='managed_lock' AND tgenabled='O'
      AND tgrelid=to_regclass($1||'.draft_orders')) AS valid`,[schema]);
  const [transfer]=await q(`SELECT
    i.indisunique AND i.indisvalid AND i.indnkeyatts=4
    AND pg_get_expr(i.indpred,i.indrelid)='(method = ''bank''::text)'
    AND (SELECT array_agg(a.attname::text ORDER BY key.n) FROM unnest(i.indkey) WITH ORDINALITY key(attnum,n)
      JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=key.attnum)
      =ARRAY['channel','direction','account_key','reference_key']
    AND (SELECT count(*) FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
      WHERE a.attrelid=i.indrelid AND a.attgenerated='s' AND a.attnotnull AND a.attcollation='pg_catalog."C"'::regcollation
        AND a.attname IN ('account_key','reference_key')
        AND pg_get_expr(d.adbin,d.adrelid) LIKE '%managed_transfer_key('||replace(a.attname,'_key','')||')')=2
    AND has_function_privilege($2, to_regprocedure($1||'.managed_transfer_key(text)'),'EXECUTE') AS ok
    FROM pg_index i WHERE i.indexrelid=to_regclass($1||'.managed_transfer')
      AND i.indrelid=to_regclass($1||'.managed_payments')`,[schema,user]);
  return seq.length===sequences.length && valid && transfer?.ok ? latest : incomplete;
}
