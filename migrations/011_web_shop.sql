-- Cửa hàng tự cung cấp chính sách. Không điền nội dung thử vào dữ liệu đã có.
ALTER TABLE web_settings ADD COLUMN IF NOT EXISTS policy jsonb NOT NULL
  DEFAULT '{}'::jsonb CHECK (jsonb_typeof(policy)='object');
INSERT INTO draft_migrations(version) VALUES(11) ON CONFLICT DO NOTHING;
