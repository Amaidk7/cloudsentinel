-- AlterTable
ALTER TABLE "cloud_resources" ADD COLUMN     "evaluated_fingerprint" TEXT,
ADD COLUMN     "missing_since" TIMESTAMP(3);
-- Makes audit_logs append-only at the DATABASE level: rows can be added, never changed or deleted.
-- (Even a bug in the app, or someone with the app's database login, cannot rewrite history.)
CREATE OR REPLACE FUNCTION audit_logs_block_changes() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_no_update_delete ON audit_logs;
CREATE TRIGGER audit_logs_no_update_delete
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION audit_logs_block_changes();
