-- Không sinh tồn, không bật kho khi nâng cấp. Mọi khóa nghiệp vụ gồm kênh của shop.
CREATE UNIQUE INDEX IF NOT EXISTS stock_identity ON draft_variants(channel,sku,code,color,size);
CREATE TABLE IF NOT EXISTS stock_settings(
 channel text PRIMARY KEY REFERENCES draft_shops, version integer NOT NULL CHECK(version>0),
 started_at timestamptz, minutes integer CHECK(minutes BETWEEN 1 AND 525600), opening jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS stock_suppliers(
 channel text REFERENCES draft_shops,code text,name text NOT NULL, contact text NOT NULL,active boolean NOT NULL,
 version integer NOT NULL CHECK(version>0), PRIMARY KEY(channel,code)
);
CREATE TABLE IF NOT EXISTS stock_balances(
 channel text,sku text,code text NOT NULL,color text NOT NULL,size text NOT NULL,
 version integer NOT NULL CHECK(version>0), good integer CHECK(good>=0),held integer NOT NULL CHECK(held>=0 AND held<=coalesce(good,0)),
 pending integer NOT NULL CHECK(pending>=0),bad integer NOT NULL CHECK(bad>=0),
 transit integer NOT NULL CHECK(transit>=0),"returning" integer NOT NULL CHECK("returning">=0),
 good_value bigint CHECK(good_value>=0), pending_value bigint CHECK(pending_value>=0),
 bad_value bigint CHECK(bad_value>=0),transit_value bigint CHECK(transit_value>=0),returning_value bigint CHECK(returning_value>=0),
 PRIMARY KEY(channel,sku),
 FOREIGN KEY(channel,sku,code,color,size) REFERENCES draft_variants(channel,sku,code,color,size)
);
CREATE TABLE IF NOT EXISTS stock_receipts(
 channel text,id uuid,number integer GENERATED ALWAYS AS IDENTITY UNIQUE,
 version integer NOT NULL CHECK(version>0), supplier text NOT NULL,external_key text COLLATE "C",
 posted boolean NOT NULL,data jsonb NOT NULL,result jsonb,
 PRIMARY KEY(channel,id),FOREIGN KEY(channel,supplier) REFERENCES stock_suppliers,
 CHECK (posted=(result IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS stock_vendor_reference ON stock_receipts(channel,supplier,external_key) WHERE posted AND external_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS stock_orders(
 channel text,order_id integer,state text NOT NULL CHECK(state IN ('held','released','shipped','closed','cancelled')),
 version integer NOT NULL CHECK(version>0),expires_at timestamptz,dispatch text,
 PRIMARY KEY(channel,order_id),FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id),
 CHECK(state='held' OR expires_at IS NULL)
);
CREATE INDEX IF NOT EXISTS stock_deadlines ON stock_orders(channel,expires_at) WHERE expires_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS stock_holds(
 channel text,order_id integer,sku text,quantity integer NOT NULL CHECK(quantity>=0),
 PRIMARY KEY(channel,order_id,sku),FOREIGN KEY(channel,order_id) REFERENCES stock_orders,
 FOREIGN KEY(channel,sku) REFERENCES stock_balances DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS stock_parcels(
 channel text,id uuid,sku text NOT NULL,source text NOT NULL,
 order_id integer,order_version integer,position integer,version integer NOT NULL CHECK(version>0),
 quantity integer NOT NULL CHECK(quantity>0),cost bigint CHECK(cost>=0),
 transit integer NOT NULL CHECK(transit>=0),delivered integer NOT NULL CHECK(delivered>=0),
 "returning" integer NOT NULL CHECK("returning">=0),pending integer NOT NULL CHECK(pending>=0),
 passed integer NOT NULL CHECK(passed>=0),bad integer NOT NULL CHECK(bad>=0),amounts jsonb NOT NULL,
 PRIMARY KEY(channel,id), UNIQUE(channel,order_id,position),
 CHECK((order_id IS NULL)=(position IS NULL) AND (order_id IS NULL)=(order_version IS NULL)),
 CHECK(transit+delivered+"returning"+pending+passed+bad=quantity),
 FOREIGN KEY(channel,sku) REFERENCES stock_balances DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(channel,order_id) REFERENCES stock_orders,
 FOREIGN KEY(order_id,order_version,position) REFERENCES managed_lines
);
CREATE INDEX IF NOT EXISTS stock_parcel_sku ON stock_parcels(channel,sku);
CREATE TABLE IF NOT EXISTS stock_documents(
 channel text REFERENCES draft_shops,number integer GENERATED ALWAYS AS IDENTITY,
 request_id uuid NOT NULL, fingerprint text NOT NULL,op text NOT NULL,source text NOT NULL, event_key text,
 order_id integer,order_version integer,receipt_id uuid, reason text NOT NULL,occurred_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),payload jsonb NOT NULL, answer jsonb NOT NULL,
 PRIMARY KEY(channel,number), UNIQUE(channel,request_id), FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id),
 FOREIGN KEY(order_id,order_version) REFERENCES managed_journal DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(channel,receipt_id) REFERENCES stock_receipts
);
CREATE UNIQUE INDEX IF NOT EXISTS stock_event ON stock_documents(channel,event_key) WHERE event_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS stock_open_once ON stock_documents(channel) WHERE op='open';
CREATE UNIQUE INDEX IF NOT EXISTS stock_ship_once ON stock_documents(channel,order_id) WHERE op='ship';
CREATE TABLE IF NOT EXISTS stock_movements(
 channel text, number integer,seq integer,sku text NOT NULL,delta jsonb NOT NULL,after_state jsonb NOT NULL,detail jsonb NOT NULL,
 PRIMARY KEY(channel,number,seq),FOREIGN KEY(channel,number) REFERENCES stock_documents,
 FOREIGN KEY(channel,sku) REFERENCES stock_balances
);
CREATE INDEX IF NOT EXISTS stock_by_sku ON stock_movements(channel,sku,number,seq);
CREATE TABLE IF NOT EXISTS stock_trials(
 room_id text PRIMARY KEY,channel text UNIQUE NOT NULL REFERENCES draft_shops
);

-- Chặn tiến trình cũ xác nhận, sửa hoặc hủy ngoài giao dịch giữ kho khi đã chốt.
CREATE OR REPLACE FUNCTION guard_stock_order() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE mode text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM stock_settings WHERE channel=NEW.channel AND started_at IS NOT NULL) THEN RETURN NEW; END IF;
 SELECT state INTO mode FROM stock_orders WHERE channel=NEW.channel AND order_id=NEW.id;
 IF NEW.status='confirmed' AND (mode IS NULL OR mode='cancelled') OR
    NEW.status='cancelled' AND mode IN ('held','shipped','closed') THEN RAISE EXCEPTION 'STOCK_STATE'; END IF;
 IF mode='held' AND EXISTS (
   SELECT sku FROM (
    SELECT sku, quantity AS delta FROM managed_lines WHERE order_id=NEW.id AND version=NEW.version
    UNION ALL SELECT sku,-quantity FROM stock_holds WHERE channel=NEW.channel AND order_id=NEW.id
   ) diff GROUP BY sku HAVING sum(delta)<>0
 ) THEN RAISE EXCEPTION 'STOCK_HOLD'; END IF;
 IF mode IN ('shipped','closed','released') AND EXISTS (
   SELECT 1 FROM managed_journal WHERE order_id=NEW.id AND version=NEW.version AND op IN ('add','edit')
 ) THEN RAISE EXCEPTION 'STOCK_LOCKED'; END IF;
 RETURN NEW;
END $$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='stock_order_guard' AND tgrelid='managed_orders'::regclass) THEN
   CREATE CONSTRAINT TRIGGER stock_order_guard AFTER INSERT OR UPDATE ON managed_orders
   DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION guard_stock_order();
 END IF;
END $$;
INSERT INTO draft_migrations(version) VALUES(4) ON CONFLICT DO NOTHING;
