CREATE TABLE IF NOT EXISTS draft_migrations (
  version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS draft_shops (
  channel text PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS draft_rooms (
  scope text PRIMARY KEY, channel text NOT NULL REFERENCES draft_shops, room_id text NOT NULL,
  thousands boolean NOT NULL DEFAULT true, revision integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(channel,room_id)
);
CREATE TABLE IF NOT EXISTS draft_products (
  channel text NOT NULL REFERENCES draft_shops, code text NOT NULL, name text NOT NULL,
  aliases jsonb NOT NULL DEFAULT '[]', PRIMARY KEY(channel,code)
);
CREATE TABLE IF NOT EXISTS draft_variants (
  channel text NOT NULL, sku text NOT NULL, code text NOT NULL, color text NOT NULL, size text NOT NULL,
  price integer NOT NULL CHECK(price BETWEEN 1 AND 100000000), active boolean NOT NULL,
  PRIMARY KEY(channel,sku), FOREIGN KEY(channel,code) REFERENCES draft_products,
  UNIQUE(channel,code,color,size)
);
CREATE TABLE IF NOT EXISTS draft_prices (
  scope text NOT NULL REFERENCES draft_rooms, sku text NOT NULL,
  price integer NOT NULL CHECK(price BETWEEN 1 AND 100000000), PRIMARY KEY(scope,sku)
);
CREATE TABLE IF NOT EXISTS draft_customers (
  scope text NOT NULL REFERENCES draft_rooms, customer text NOT NULL, number integer NOT NULL CHECK(number > 0),
  nickname text NOT NULL, username text NOT NULL,
  PRIMARY KEY(scope,customer), UNIQUE(scope,number)
);
CREATE TABLE IF NOT EXISTS draft_orders (
  scope text NOT NULL, customer text NOT NULL, version integer NOT NULL DEFAULT 0,
  PRIMARY KEY(scope,customer), FOREIGN KEY(scope,customer) REFERENCES draft_customers
);
CREATE TABLE IF NOT EXISTS draft_events (
  scope text NOT NULL, event_key text NOT NULL, customer text NOT NULL, comment text NOT NULL,
  received_at timestamptz NOT NULL, PRIMARY KEY(scope,event_key),
  UNIQUE(scope,customer,event_key), FOREIGN KEY(scope,customer) REFERENCES draft_orders
);
CREATE TABLE IF NOT EXISTS draft_lines (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, scope text NOT NULL, customer text NOT NULL,
  event_key text NOT NULL, sku text, name text NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 999),
  base_price integer, price integer NOT NULL CHECK(price BETWEEN 1 AND 100000000), reason text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true, changed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(scope,customer,event_key) REFERENCES draft_events(scope,customer,event_key)
);
CREATE INDEX IF NOT EXISTS drafts_by_room ON draft_lines(scope,customer);
CREATE TABLE IF NOT EXISTS draft_requests (
  scope text NOT NULL REFERENCES draft_rooms, request_id uuid NOT NULL, fingerprint text NOT NULL,
  answer jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(scope,request_id)
);
CREATE TABLE IF NOT EXISTS draft_history (
  scope text NOT NULL REFERENCES draft_rooms, revision integer NOT NULL, op text NOT NULL,
  customer text, detail jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(scope,revision)
);
INSERT INTO draft_migrations(version) VALUES(1) ON CONFLICT DO NOTHING;
