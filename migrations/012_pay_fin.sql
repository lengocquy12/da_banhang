-- Mã gửi riêng cho khách khác hẳn mã trả về của nhà cung cấp.
-- Không cấp liên kết hàng loạt cho các yêu cầu cũ.
ALTER TABLE pay_qr ADD COLUMN IF NOT EXISTS guest_token text;
ALTER TABLE pay_qr ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE pay_qr ADD COLUMN IF NOT EXISTS recipient_tag text;
CREATE UNIQUE INDEX IF NOT EXISTS pay_guest_link ON pay_qr (channel,guest_token) WHERE guest_token IS NOT NULL;

-- Ảnh chụp kiểm đếm, chỉ ghi nối tiếp. Không phải chứng từ làm biến động quỹ.
CREATE TABLE IF NOT EXISTS finance_day_counts (
  channel text REFERENCES draft_shops(channel),
  request_id uuid NOT NULL,
  business_day date NOT NULL,
  revision integer NOT NULL CHECK (revision>0),
  actor text NOT NULL CHECK (btrim(actor)<>''),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  fingerprint text NOT NULL,
  report jsonb NOT NULL,
  PRIMARY KEY(channel,request_id),
  UNIQUE(channel,business_day,revision)
);
INSERT INTO draft_migrations(version) VALUES(12) ON CONFLICT DO NOTHING;
