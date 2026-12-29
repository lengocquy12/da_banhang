import { readFileSync } from 'node:fs';
import pg from 'pg';

export const migrations = ['001_drafts','002_managed','003_transfer_keys','004_stock','005_print',
  '006_channels','007_finance','008_web','009_pay','010_operations','011_web_shop','012_pay_fin','013_deposits'].map(file => ({
  version:file.slice(0,3), sql:readFileSync(new URL('../../migrations/'+file+'.sql',import.meta.url),'utf8')
}));
export const latest = migrations.at(-1).version;

// Cấu trúc dùng chung cho lệnh cấp quyền và kiểm tra bằng chính role ứng dụng.
const jobUpdates=['render_version','state','attempts','attempt','windows_id','error_code','updated_at','next_at'];
const layout = {
  deposit_policies:'channel revision amount enabled mode account account_number bank request_id fingerprint actor recorded_at',
  order_deposits:'channel order_id revision fixed temporary started_at confirmed_at waived_at waived_by waiver_reason waiver_version',
  shop_accounts:'channel username display_name password_hash role locked created_at',
  shop_sessions:'id channel username token_hash created_at expires_at last_seen revoked_at',
  shop_audit:'id channel actor action object_id outcome recorded_at',
  finance_day_counts:'channel request_id business_day revision actor recorded_at fingerprint report',
  shop_returns:'channel order_id parcel_id document_no quantity amount cost request_id recorded_at reason actor fingerprint',
  shop_cod_refunds:'channel order_id request_id settlement_id amount account reference reason occurred_at recorded_at actor fingerprint reference_key',
  shop_runs:'channel room_id request_id created_at label fingerprint',
  shop_steps:'channel step request_id answer recorded_at',
  finance_entries:'channel version request_id op fingerprint actor reference_key occurred_at recorded_at data answer',
  web_settings:'channel version name enabled updated_at policy',
  web_listings:'channel code content',
  web_requests:'channel source request_id fingerprint actor order_id token answer recorded_at',
  pay_actions:'channel request_id op fingerprint answer actor recorded_at',
  pay_shipments:'channel order_id carrier tracking amount advance version occurred_at recorded_at',
  pay_settlements:'channel request_id reference reference_key account occurred_at recorded_at actor fingerprint net',
  pay_allocations:'channel request_id order_id amount fee',
  pay_qr:'channel request_id order_id version stock_version amount provider order_code link_id account checkout qr return_id state expires_at recorded_at guest_token cancelled_at recipient_tag purpose snapshot sequence_no claimed_at next_check_at checks',
  pay_events:'channel request_id source reference fingerprint order_id amount reason detail state recorded_at decision actor resolved_at',
  print_settings:'channel host_key test_id revision enabled updated_at',
  print_jobs:'id channel host_key request_id order_id version origin document_kind device_id name driver simulated paper revision reason created_at '+jobUpdates.join(' '),
  stock_settings:'channel version started_at minutes opening',
  stock_suppliers:'channel code name contact active version',
  stock_balances:'channel sku code color size version good held pending bad transit returning good_value pending_value bad_value transit_value returning_value',
  stock_receipts:'channel id number version supplier external_key posted data result',
  stock_orders:'channel order_id state version expires_at dispatch',
  stock_holds:'channel order_id sku quantity',
  stock_parcels:'channel id sku source order_id order_version position version quantity cost transit delivered returning pending passed bad amounts',
  stock_documents:'channel number request_id fingerprint op source event_key order_id order_version receipt_id reason occurred_at recorded_at payload answer',
  stock_movements:'channel number seq sku delta after_state detail',
  stock_trials:'room_id channel',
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
  managed_orders:'id channel scope customer draft_version version status stage packing_note source',
  managed_contacts:'order_id version recipient phone address note',
  managed_sources:'scope customer event_key comment',
  managed_lines:'order_id version position scope customer event_key draft_line sku name color size quantity price',
  managed_payments:'id channel order_id version direction amount occurred_at recorded_at method account reference receipt_id reason account_key reference_key',
  managed_slips:'order_id version snapshot created_at',
  managed_journal:'order_id channel version request_id fingerprint op reason fields answer recorded_at'
};
const mutable = ['order_deposits','shop_accounts','shop_sessions','web_settings','web_listings','pay_shipments','pay_qr','pay_events',
  'print_settings','stock_settings','stock_suppliers','stock_balances','stock_receipts','stock_orders','stock_holds','stock_parcels',
  'draft_shops','draft_rooms','draft_products','draft_variants','draft_prices','draft_orders','draft_lines','managed_orders'];
const sequences = ['stock_documents_number_seq','stock_receipts_number_seq','draft_lines_id_seq','managed_orders_id_seq','managed_payments_id_seq'];
const tables = Object.keys(layout);
const rights = name => ['SELECT',...(name==='draft_migrations'?[]:['INSERT']),
  ...(mutable.includes(name)?['UPDATE']:[]),...(name==='draft_prices'?['DELETE']:[])];

export async function grantApplication(client, role) {
  const user = pg.escapeIdentifier(role);
  for (const table of tables) {
    await client.query(`REVOKE ALL ON ${table} FROM ${user};
      GRANT ${rights(table).join(',')} ON ${table} TO ${user}`);
  }
  await client.query(`GRANT UPDATE (${jobUpdates.join(',')}) ON print_jobs TO ${user}`);
  await client.query(`REVOKE ALL ON FUNCTION guard_stock_order() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION guard_stock_order() TO ${user};
    REVOKE ALL ON FUNCTION managed_transfer_key(text) FROM PUBLIC;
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
  if (versions.map(v=>v.version).join()==='1,2,3') return '003';
  if (versions.map(v=>v.version).join()==='1,2,3,4') return '004';
  if (versions.length<migrations.length && versions.length>=5 && versions.every((v,i)=>v.version===i+1)) return migrations[versions.length-1].version;
  if (versions.map(v=>v.version).join()!==migrations.map(m=>Number(m.version)).join()) return incomplete;
  const keys = {deposit_policies:1,order_deposits:2,shop_accounts:1,shop_sessions:1,shop_audit:1,finance_day_counts:1,
    shop_returns:3,shop_cod_refunds:2,shop_runs:2,shop_steps:1,finance_entries:1,web_settings:1,web_listings:2,web_requests:2,
    pay_actions:1,pay_shipments:1,pay_settlements:1,pay_allocations:2,pay_qr:2,pay_events:2,
    print_settings:2,print_jobs:3,stock_settings:1,stock_suppliers:1,stock_balances:1,stock_receipts:1,stock_orders:1,stock_holds:2,stock_parcels:3,
    stock_documents:4,stock_movements:2,stock_trials:1,draft_lines:1,draft_orders:1,draft_events:1,managed_orders:2,managed_lines:4,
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
  const [stock]=await q(`SELECT
    (SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname=$1 AND i.indisunique AND i.indisvalid AND c.relname IN
      ('stock_identity','stock_vendor_reference','stock_event','stock_open_once','stock_ship_once','stock_documents_channel_request_id_key'))=6
    AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='stock_order_guard' AND tgenabled='O'
      AND tgdeferrable AND tgrelid=to_regclass($1||'.managed_orders'))
    AND has_function_privilege($2,to_regprocedure($1||'.guard_stock_order()'),'EXECUTE') AS ok`,[schema,user]);
  const [print]=await q(`SELECT
    (SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
      WHERE i.indrelid=to_regclass($1||'.print_jobs') AND i.indisunique AND i.indisvalid AND (
        (c.relname='print_auto_once' AND pg_get_expr(i.indpred,i.indrelid)='(origin = ''auto''::text)'
          AND pg_get_indexdef(i.indexrelid) LIKE '%(channel, order_id, document_kind) WHERE %')
        OR (c.relname='print_one_sender' AND pg_get_expr(i.indpred,i.indrelid)='(state = ''sending''::text)'
          AND pg_get_indexdef(i.indexrelid) LIKE '%(device_id) WHERE %')
        OR (i.indpred IS NULL AND pg_get_indexdef(i.indexrelid) LIKE '%(channel, origin, request_id)')))=3
    AND NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass($1||'.print_jobs')
      AND attnum>0 AND NOT attisdropped AND has_column_privilege($2,attrelid,attnum,'UPDATE')<>(attname::text=ANY($3::text[]))) AS ok`,
    [schema,user,jobUpdates]);
  const required=['pay_qr_sequence','deposit_policies_channel_request_id_key','pay_guest_link','finance_day_counts_channel_business_day_revision_key','shop_sessions_token_hash_key',
    'shop_return_line','shop_cod_refunds_channel_reference_key_key',
    'finance_once','finance_document','finance_resolution','finance_entries_channel_request_id_key',
    'web_requests_channel_token_key','web_requests_channel_order_id_key','pay_tracking','pay_reference',
    'pay_qr_one','pay_settlements_channel_reference_key_key','pay_events_channel_source_fingerprint_key'];
  const indexes=await q(`SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 AND i.indisunique AND i.indisvalid
    AND c.relname=ANY($2)`,[schema,required]);
  return indexes.length===required.length && seq.length===sequences.length && valid && transfer?.ok && stock?.ok && print?.ok ? latest : incomplete;
}
