-- UX-01. Lịch sử 012 không có dòng order_deposits nên tiếp tục theo nghĩa vụ gốc.
CREATE TABLE IF NOT EXISTS deposit_policies (
  channel text REFERENCES draft_shops(channel), revision integer CHECK(revision>0),
  amount integer NOT NULL CHECK(amount BETWEEN 1 AND 100000000), enabled boolean NOT NULL,
  mode text NOT NULL CHECK(mode IN ('practice','payos','local')),
  account text NOT NULL, account_number text NOT NULL, bank text NOT NULL,
  request_id uuid NOT NULL, fingerprint text NOT NULL, actor text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(channel, revision), UNIQUE(channel,request_id),
  CHECK (mode<>'local' OR (bank ~ '^[0-9]{6}$' AND account_number ~ '^[0-9]{6,19}$' AND btrim(account)<>''))
);
CREATE TABLE IF NOT EXISTS order_deposits (
  channel text, order_id integer, revision integer NOT NULL, fixed integer NOT NULL CHECK(fixed>0),
  temporary boolean NOT NULL, started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  confirmed_at timestamptz, waived_at timestamptz, waived_by text, waiver_reason text, waiver_version integer,
  PRIMARY KEY(channel,order_id),
  FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id),
  FOREIGN KEY(channel,revision) REFERENCES deposit_policies(channel,revision),
  CHECK(temporary = (confirmed_at IS NULL)),
  CHECK((waived_at IS NULL AND waived_by IS NULL AND waiver_reason IS NULL AND waiver_version IS NULL)
    OR (waived_at IS NOT NULL AND waived_by IS NOT NULL AND waiver_reason IS NOT NULL
       AND btrim(waiver_reason)<>'' AND waiver_version IS NOT NULL AND waiver_version>0))
);
CREATE INDEX IF NOT EXISTS deposit_waiting ON order_deposits(channel,started_at) WHERE temporary;
ALTER TABLE managed_orders DROP CONSTRAINT IF EXISTS managed_orders_source_check;
ALTER TABLE managed_orders ADD CONSTRAINT managed_orders_source_check CHECK(source IN ('web','zalo','manual','tiktok_live'));
ALTER TABLE web_requests DROP CONSTRAINT IF EXISTS web_requests_source_check;
ALTER TABLE web_requests ADD CONSTRAINT web_requests_source_check CHECK(source IN ('web','zalo','manual','settings'));
ALTER TABLE pay_qr DROP CONSTRAINT IF EXISTS pay_qr_provider_check;
ALTER TABLE pay_qr ADD CONSTRAINT pay_qr_provider_check CHECK(provider IN ('practice','payos','local'));
ALTER TABLE pay_events DROP CONSTRAINT IF EXISTS pay_events_source_check;
ALTER TABLE pay_events ADD CONSTRAINT pay_events_source_check CHECK(source IN ('practice','payos','cod','local'));
ALTER TABLE pay_qr ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'balance' CHECK(purpose IN ('balance','deposit'));
ALTER TABLE pay_qr ADD COLUMN IF NOT EXISTS snapshot jsonb;
ALTER TABLE pay_qr ADD COLUMN IF NOT EXISTS sequence_no integer;
ALTER TABLE pay_qr ADD COLUMN IF NOT EXISTS claimed_at timestamptz;
ALTER TABLE pay_qr ADD COLUMN IF NOT EXISTS next_check_at timestamptz;
ALTER TABLE pay_qr ADD COLUMN IF NOT EXISTS checks integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS pay_qr_sequence ON pay_qr(channel,order_id,purpose,sequence_no) WHERE purpose='deposit';
CREATE INDEX IF NOT EXISTS pay_qr_waiting ON pay_qr(channel,next_check_at)
  WHERE purpose='deposit' AND state IN ('creating','review','pending','invalid') AND cancelled_at IS NULL;
-- Phiên bản lúc xếp hàng là bất biến. Chỉ chốt bản hiển thị khi lấy lệnh gửi.
ALTER TABLE print_jobs ADD COLUMN IF NOT EXISTS render_version integer;
ALTER TABLE print_jobs DROP CONSTRAINT IF EXISTS print_render_slip;
ALTER TABLE print_jobs ADD CONSTRAINT print_render_slip FOREIGN KEY(order_id,render_version)
 REFERENCES managed_slips(order_id,version);
INSERT INTO draft_migrations(version) VALUES(13) ON CONFLICT DO NOTHING;
