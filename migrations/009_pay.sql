-- Khóa chống lặp từng lệnh. Chỉ managed_payments và pay_allocations tạo dòng tiền.
-- Thông báo và các mục chờ đối chiếu không thay đổi số dư.
CREATE TABLE IF NOT EXISTS pay_actions (
  channel text REFERENCES draft_shops, request_id uuid, op text NOT NULL, fingerprint text NOT NULL,
  answer jsonb NOT NULL, actor text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(channel,request_id)
);
CREATE TABLE IF NOT EXISTS pay_shipments (
  channel text, order_id integer, carrier text NOT NULL CHECK(btrim(carrier) <> ''),
  tracking text NOT NULL, amount bigint NOT NULL CHECK(amount BETWEEN 0 AND 9007199254740991),
  advance bigint NOT NULL CHECK(advance BETWEEN 0 AND 9007199254740991),
  version integer NOT NULL CHECK(version>0), occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(channel,order_id), FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS pay_tracking ON pay_shipments(channel,managed_transfer_key(tracking));
CREATE TABLE IF NOT EXISTS pay_settlements (
  channel text REFERENCES draft_shops, request_id uuid, reference text NOT NULL,
  reference_key text COLLATE "C" GENERATED ALWAYS AS (managed_transfer_key(reference)) STORED NOT NULL,
  account text NOT NULL, occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), actor text NOT NULL,
  fingerprint text NOT NULL, net bigint NOT NULL CHECK(net BETWEEN 0 AND 9007199254740991),
  PRIMARY KEY(channel,request_id), UNIQUE(channel,reference_key), CHECK(reference_key<>'')
);
CREATE TABLE IF NOT EXISTS pay_allocations (
  channel text, request_id uuid, order_id integer,
  amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
  fee bigint NOT NULL CHECK(fee BETWEEN 0 AND amount),
  PRIMARY KEY(channel,request_id,order_id),
  FOREIGN KEY(channel,request_id) REFERENCES pay_settlements,
  FOREIGN KEY(channel,order_id) REFERENCES pay_shipments
);
CREATE INDEX IF NOT EXISTS pay_allocations_order ON pay_allocations(channel,order_id);
CREATE TABLE IF NOT EXISTS pay_qr (
  channel text, request_id uuid, order_id integer NOT NULL, version integer NOT NULL,
  stock_version integer NOT NULL, amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
  provider text NOT NULL CHECK(provider IN ('practice','payos')), order_code bigint NOT NULL UNIQUE,
  link_id text, account text NOT NULL, checkout text, qr text, return_id uuid NOT NULL UNIQUE,
  state text NOT NULL CHECK(state IN ('creating','pending','invalid','paid','review')),
  expires_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(channel,request_id), UNIQUE(channel,provider,link_id),
  FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id),
  FOREIGN KEY(order_id,version) REFERENCES managed_journal(order_id,version)
);
CREATE UNIQUE INDEX IF NOT EXISTS pay_qr_one ON pay_qr(channel,order_id) WHERE state IN ('creating','pending');
CREATE TABLE IF NOT EXISTS pay_events (
  channel text REFERENCES draft_shops, request_id uuid, source text NOT NULL CHECK(source IN ('practice','payos','cod')),
  reference text NOT NULL, fingerprint text NOT NULL, order_id integer,
  amount bigint CHECK(amount BETWEEN 0 AND 9007199254740991), reason text NOT NULL, detail jsonb NOT NULL,
  state text NOT NULL CHECK(state IN ('review','applied','duplicate','resolved')),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), decision text, actor text, resolved_at timestamptz,
  PRIMARY KEY(channel,request_id), UNIQUE(channel,source,fingerprint),
  FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS pay_reference ON pay_events(channel,managed_transfer_key(reference))
  WHERE state='applied';
CREATE INDEX IF NOT EXISTS pay_review ON pay_events(channel,recorded_at) WHERE state='review';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='shop_cod_refunds'::regclass AND conname='cod_original') THEN
    ALTER TABLE shop_cod_refunds ADD CONSTRAINT cod_original FOREIGN KEY(channel,settlement_id,order_id)
      REFERENCES pay_allocations(channel,request_id,order_id);
  END IF;
END $$;
INSERT INTO draft_migrations(version) VALUES(9) ON CONFLICT DO NOTHING;
