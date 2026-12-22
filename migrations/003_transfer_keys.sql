-- Dùng quy tắc Unicode cố định cho cả dữ liệu cũ, yêu cầu mới và chỉ mục.
-- NFKC, bỏ các ký tự khoảng trắng của JS, giữ dấu và hoa hóa theo ICU gốc.
CREATE OR REPLACE FUNCTION managed_transfer_key(value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN normalize(upper(translate(normalize(value,NFKC),
  U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF',
  '') COLLATE pg_catalog."unicode"),NFKC);

DO $migration$
DECLARE collisions text;
BEGIN
  LOCK TABLE managed_payments IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM draft_migrations WHERE version=3) THEN RETURN; END IF;

  -- Chỉ báo ID nội bộ, tuyệt đối không sửa, gộp hoặc xóa khoản thu/hoàn.
  SELECT string_agg(ids, ' / ' ORDER BY first_id) INTO collisions FROM (
    SELECT min(id) AS first_id,string_agg(id::text,',' ORDER BY id) AS ids
    FROM managed_payments WHERE method='bank'
    GROUP BY channel,direction,managed_transfer_key(account) COLLATE "C",managed_transfer_key(reference) COLLATE "C"
    HAVING count(*)>1
  ) duplicates;
  IF collisions IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE='P0403', MESSAGE='TRANSFER_CONFLICT', DETAIL=collisions;
  END IF;

  ALTER TABLE managed_payments
    ADD COLUMN account_key text COLLATE "C" GENERATED ALWAYS AS (managed_transfer_key(account)) STORED NOT NULL,
    ADD COLUMN reference_key text COLLATE "C" GENERATED ALWAYS AS (managed_transfer_key(reference)) STORED NOT NULL,
    ADD CONSTRAINT managed_keys_present CHECK (account_key<>'' AND reference_key<>'');
  DROP INDEX managed_transfer;
  CREATE UNIQUE INDEX managed_transfer ON managed_payments
    (channel,direction,account_key,reference_key) WHERE method='bank';
  INSERT INTO draft_migrations(version) VALUES(3);
END $migration$;
