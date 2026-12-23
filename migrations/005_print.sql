-- Chỉ lưu tham chiếu phiếu. Dữ liệu khách, nội dung in và tệp máy in không vào bảng này.
CREATE TABLE IF NOT EXISTS print_jobs (
  id uuid PRIMARY KEY, channel text NOT NULL REFERENCES draft_shops,
  host_key text NOT NULL, request_id uuid NOT NULL, order_id integer, version integer,
  origin text NOT NULL CHECK (origin IN ('auto','test','reprint')),
  document_kind text NOT NULL CHECK (document_kind IN ('bill','test')),
  device_id text NOT NULL, name text NOT NULL, driver text NOT NULL,
  simulated boolean NOT NULL, paper integer NOT NULL CHECK (paper IN (58,80)),
  revision integer NOT NULL CHECK (revision>=0),
  reason text NOT NULL DEFAULT '' CHECK (length(reason)<=160),
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','sending','sent','review','unknown','simulated')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 4),
  attempt uuid, windows_id integer CHECK (windows_id>0), error_code text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  next_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(channel,origin,request_id), UNIQUE(channel,host_key,id),
  FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id),
  FOREIGN KEY(order_id,version) REFERENCES managed_slips(order_id,version),
  CHECK ((origin='test' AND document_kind='test' AND order_id IS NULL AND version IS NULL)
      OR (origin<>'test' AND document_kind='bill' AND order_id IS NOT NULL AND version IS NOT NULL)),
  CHECK ((origin='reprint')=(length(trim(reason))>0)),
  CHECK (state NOT IN ('sending','simulated','sent','unknown') OR attempt IS NOT NULL),
  CHECK (state<>'sent' OR (windows_id IS NOT NULL AND NOT simulated)),
  CHECK (state<>'simulated' OR simulated)
);
CREATE UNIQUE INDEX IF NOT EXISTS print_auto_once ON print_jobs(channel,order_id,document_kind) WHERE origin='auto';
CREATE UNIQUE INDEX IF NOT EXISTS print_one_sender ON print_jobs(device_id) WHERE state='sending';
CREATE INDEX IF NOT EXISTS print_pending ON print_jobs(host_key,state,next_at);
CREATE INDEX IF NOT EXISTS print_history ON print_jobs(channel,order_id,created_at DESC);

-- Mỗi schema và mỗi máy chạy Node có cấu hình riêng. Một cấu hình phải có phiếu thử gốc.
CREATE TABLE IF NOT EXISTS print_settings (
  channel text NOT NULL REFERENCES draft_shops, host_key text NOT NULL,
  test_id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
  enabled boolean NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(channel,host_key),
  FOREIGN KEY(channel,host_key,test_id) REFERENCES print_jobs(channel,host_key,id)
);
INSERT INTO draft_migrations(version) VALUES(5) ON CONFLICT DO NOTHING;
