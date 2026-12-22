-- Một đơn cho mỗi nháp. Các dòng, phiếu, liên hệ và lịch sử đều thêm theo phiên bản.
CREATE UNIQUE INDEX IF NOT EXISTS draft_room_channel ON draft_rooms(scope,channel);
CREATE UNIQUE INDEX IF NOT EXISTS draft_line_origin ON draft_lines(scope,customer,event_key,id);

CREATE TABLE IF NOT EXISTS managed_orders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel text NOT NULL, scope text NOT NULL, customer text NOT NULL,
  draft_version integer NOT NULL CHECK(draft_version >= 0),
  version integer NOT NULL CHECK(version > 0),
  status text NOT NULL CHECK(status IN ('draft','confirmed','cancelled')),
  stage text NOT NULL CHECK(stage IN ('waiting','packing','ready','stopped')),
  packing_note text NOT NULL DEFAULT '',
  UNIQUE(scope,customer), UNIQUE(id,scope,customer), UNIQUE(channel,id),
  FOREIGN KEY(scope,channel) REFERENCES draft_rooms(scope,channel),
  FOREIGN KEY(scope,customer) REFERENCES draft_orders,
  CHECK ((status='cancelled')=(stage='stopped')),
  CHECK (status<>'draft' OR stage='waiting')
);
CREATE INDEX IF NOT EXISTS managed_by_room ON managed_orders(channel,scope,status);

CREATE TABLE IF NOT EXISTS managed_journal (
  order_id integer NOT NULL, channel text NOT NULL, version integer NOT NULL CHECK(version>0),
  request_id uuid NOT NULL, fingerprint text NOT NULL, op text NOT NULL,
  reason text NOT NULL DEFAULT '', fields text[] NOT NULL, answer jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(order_id,version), UNIQUE(channel,request_id),
  FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id)
);

CREATE TABLE IF NOT EXISTS managed_contacts (
  order_id integer NOT NULL, version integer NOT NULL,
  recipient text NOT NULL, phone text NOT NULL, address text NOT NULL, note text NOT NULL,
  PRIMARY KEY(order_id,version),
  FOREIGN KEY(order_id,version) REFERENCES managed_journal DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE IF NOT EXISTS managed_sources (
  scope text NOT NULL, customer text NOT NULL, event_key text NOT NULL, comment text NOT NULL,
  PRIMARY KEY(scope,event_key), UNIQUE(scope,customer,event_key),
  FOREIGN KEY(scope,customer) REFERENCES managed_orders(scope,customer)
);
CREATE TABLE IF NOT EXISTS managed_lines (
  order_id integer NOT NULL, version integer NOT NULL, position integer NOT NULL CHECK(position>0),
  scope text NOT NULL, customer text NOT NULL, event_key text NOT NULL, draft_line integer,
  sku text, name text NOT NULL, color text NOT NULL, size text NOT NULL,
  quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 999),
  price integer NOT NULL CHECK(price BETWEEN 1 AND 100000000),
  PRIMARY KEY(order_id,version,position), UNIQUE(order_id,version,draft_line),
  FOREIGN KEY(order_id,scope,customer) REFERENCES managed_orders(id,scope,customer),
  FOREIGN KEY(scope,customer,event_key) REFERENCES managed_sources(scope,customer,event_key),
  FOREIGN KEY(scope,customer,event_key,draft_line) REFERENCES draft_lines(scope,customer,event_key,id),
  FOREIGN KEY(order_id,version) REFERENCES managed_journal DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX IF NOT EXISTS managed_skus ON managed_lines(sku,scope);

CREATE TABLE IF NOT EXISTS managed_payments (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel text NOT NULL, order_id integer NOT NULL, version integer NOT NULL,
  direction text NOT NULL CHECK(direction IN ('in','out')),
  amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
  occurred_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
  method text NOT NULL CHECK(method IN ('cash','bank')),
  account text NOT NULL CHECK(btrim(account)<>''),
  reference text NOT NULL CHECK(btrim(reference)<>''),
  receipt_id integer, reason text NOT NULL,
  UNIQUE(order_id,version), UNIQUE(order_id,id),
  FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id),
  FOREIGN KEY(order_id,version) REFERENCES managed_journal DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(order_id,receipt_id) REFERENCES managed_payments(order_id,id),
  CHECK ((direction='in' AND receipt_id IS NULL) OR
         (direction='out' AND receipt_id IS NOT NULL AND btrim(reason)<>''))
);
CREATE UNIQUE INDEX IF NOT EXISTS managed_transfer ON managed_payments
  (channel,direction,upper(regexp_replace(account,'[[:space:]]+','','g')),
   upper(regexp_replace(reference,'[[:space:]]+','','g'))) WHERE method='bank';
CREATE UNIQUE INDEX IF NOT EXISTS managed_receipt ON managed_payments(channel,reference) WHERE method='cash';

CREATE TABLE IF NOT EXISTS managed_slips (
  order_id integer NOT NULL, version integer NOT NULL, snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(order_id,version),
  FOREIGN KEY(order_id,version) REFERENCES managed_journal
);

-- Cả tiến trình ORDER-01 còn mở cũng phải dừng ghi nếu đơn đã khóa.
CREATE OR REPLACE FUNCTION protect_draft() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM managed_orders WHERE scope=NEW.scope AND customer=NEW.customer AND status<>'draft') THEN
    RAISE EXCEPTION 'MANAGED';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER managed_lock BEFORE UPDATE OF version ON draft_orders
  FOR EACH ROW EXECUTE FUNCTION protect_draft();

INSERT INTO draft_migrations(version) VALUES(2) ON CONFLICT DO NOTHING;
