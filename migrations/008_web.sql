-- Publish only explicitly enabled SKUs. Registration does not reserve or print.
CREATE TABLE IF NOT EXISTS web_settings (
  channel text PRIMARY KEY REFERENCES draft_shops,
  version integer NOT NULL CHECK (version > 0),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 72),
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS web_listings (
  channel text NOT NULL REFERENCES web_settings,
  code text NOT NULL,
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  PRIMARY KEY(channel,code),
  FOREIGN KEY(channel,code) REFERENCES draft_products(channel,code)
);
CREATE TABLE IF NOT EXISTS web_requests (
  channel text NOT NULL REFERENCES draft_shops,
  source text NOT NULL CHECK (source IN ('web','zalo','settings')),
  request_id uuid NOT NULL,
  fingerprint text NOT NULL,
  actor text NOT NULL,
  order_id integer,
  token text COLLATE "C",
  answer jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(channel,source,request_id),
  UNIQUE(channel,token), UNIQUE(channel,order_id),
  FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id),
  CHECK ((source = 'settings') = (order_id IS NULL)),
  CHECK ((source = 'web') = (token IS NOT NULL)),
  CHECK (length(token)=43)
);
INSERT INTO draft_migrations(version) VALUES(8) ON CONFLICT DO NOTHING;
