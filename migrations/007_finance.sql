-- Không sao chép các khoản đã ghi trong ORDER, PAY hoặc STOCK. Sổ chiếu từ
-- đúng chứng từ bền vững ở mỗi nguồn cùng các lệnh tài chính chỉ được nối thêm.
CREATE TABLE IF NOT EXISTS finance_entries (
  channel text NOT NULL REFERENCES draft_shops(channel),
  version integer NOT NULL CHECK (version > 0),
  request_id uuid NOT NULL,
  op text NOT NULL CHECK (op IN ('draft','open','entry','policy','resolve')),
  fingerprint text NOT NULL,
  actor text NOT NULL CHECK (btrim(actor) <> ''),
  reference_key text COLLATE "C",
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  data jsonb NOT NULL,
  answer jsonb NOT NULL,
  PRIMARY KEY(channel,version),
  UNIQUE(channel,request_id),
  CHECK ((op='entry')=(reference_key IS NOT NULL) AND reference_key IS DISTINCT FROM '')
);
CREATE UNIQUE INDEX IF NOT EXISTS finance_once ON finance_entries(channel) WHERE op='open';
CREATE UNIQUE INDEX IF NOT EXISTS finance_document ON finance_entries(channel,reference_key) WHERE reference_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS finance_resolution ON finance_entries(channel,(data->>'key')) WHERE op='resolve';
CREATE INDEX IF NOT EXISTS finance_by_date ON finance_entries(channel,occurred_at,version);
INSERT INTO draft_migrations(version) VALUES(7) ON CONFLICT DO NOTHING;
