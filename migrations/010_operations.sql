-- Tài khoản và phiên chỉ thuộc một shop. Nhật ký chỉ lưu mã và kết quả.
CREATE TABLE IF NOT EXISTS shop_accounts (
  channel text REFERENCES draft_shops, username text NOT NULL,
  display_name text NOT NULL, password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner','staff')),
  locked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(channel,username)
);
CREATE TABLE IF NOT EXISTS shop_sessions (
  id uuid PRIMARY KEY, channel text NOT NULL, username text NOT NULL,
  token_hash text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL, last_seen timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz, FOREIGN KEY(channel,username) REFERENCES shop_accounts
);
CREATE INDEX IF NOT EXISTS shop_sessions_active ON shop_sessions(channel,username) WHERE revoked_at IS NULL;
CREATE TABLE IF NOT EXISTS shop_audit (
  id uuid PRIMARY KEY, channel text REFERENCES draft_shops, actor text NOT NULL,
  action text NOT NULL, object_id text NOT NULL, outcome text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS shop_audit_time ON shop_audit(channel,recorded_at DESC);
INSERT INTO draft_migrations(version) VALUES(10) ON CONFLICT DO NOTHING;
