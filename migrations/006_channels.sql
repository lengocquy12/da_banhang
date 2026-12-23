-- Đơn có sẵn thuộc TikTok LIVE. Không khởi tạo lại hoặc in bù.
ALTER TABLE managed_orders ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'tiktok_live'
  CHECK (source IN ('tiktok_live','web','zalo'));
CREATE INDEX IF NOT EXISTS managed_source ON managed_orders(channel,source,status,id);

-- Một chứng từ kho trả một phần của một dòng. Giá trị lấy từ đúng phiên bản xuất.
CREATE TABLE IF NOT EXISTS shop_returns (
 channel text, order_id integer NOT NULL, parcel_id uuid NOT NULL, document_no integer NOT NULL,
 quantity integer NOT NULL CHECK(quantity>0), amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
 cost bigint CHECK(cost BETWEEN 0 AND 9007199254740991),
 request_id uuid, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason text NOT NULL CHECK(btrim(reason)<>''), actor text NOT NULL, fingerprint text NOT NULL,
 PRIMARY KEY(channel,request_id),
 FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id),
 FOREIGN KEY(channel,parcel_id) REFERENCES stock_parcels,
 FOREIGN KEY(channel,document_no) REFERENCES stock_documents
);
CREATE INDEX IF NOT EXISTS return_by_order ON shop_returns(channel,order_id);
CREATE UNIQUE INDEX IF NOT EXISTS shop_return_line ON shop_returns(channel,document_no,parcel_id);
-- Bản thử 006 ban đầu chỉ nhận một dòng cho một chứng từ giao thất bại.
ALTER TABLE shop_returns DROP CONSTRAINT IF EXISTS shop_returns_channel_document_no_key;

CREATE TABLE IF NOT EXISTS shop_cod_refunds (
 channel text, order_id integer NOT NULL, request_id uuid, settlement_id uuid NOT NULL,
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
 account text NOT NULL, reference text NOT NULL, reason text NOT NULL CHECK(btrim(reason)<>''),
 occurred_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 actor text NOT NULL, fingerprint text NOT NULL,
 reference_key text COLLATE "C" GENERATED ALWAYS AS (managed_transfer_key(reference)) STORED NOT NULL,
 PRIMARY KEY(channel,request_id), UNIQUE(channel,reference_key), CHECK(reference_key<>''),
 FOREIGN KEY(channel,order_id) REFERENCES managed_orders(channel,id)
);
CREATE INDEX IF NOT EXISTS cod_refunds_order ON shop_cod_refunds(channel,order_id);

-- Các phiên thực hành không được dùng để chọn shop khi chạy ở môi trường bán.
CREATE TABLE IF NOT EXISTS shop_runs (
 channel text PRIMARY KEY REFERENCES draft_shops, room_id text NOT NULL UNIQUE REFERENCES stock_trials,
 request_id uuid NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 label text NOT NULL, fingerprint text NOT NULL
);
CREATE TABLE IF NOT EXISTS shop_steps (
 channel text REFERENCES shop_runs, step integer CHECK(step BETWEEN 1 AND 6),
 request_id uuid NOT NULL, answer jsonb NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(channel,step), UNIQUE(channel,request_id)
);
INSERT INTO draft_migrations(version) VALUES(6) ON CONFLICT DO NOTHING;
