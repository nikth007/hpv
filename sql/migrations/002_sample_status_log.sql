-- 002: immutable per-sample status transition log (brief section 4.3).
--
-- audit_logs is generic (action, entity_type, entity_id, metadata) and records
-- one batch-level row for N samples on dispatch and receipt. There was no way
-- to answer "what happened to THIS sample, when, and who did it" -- which is
-- the question a programme review asks.
--
-- Additive only.

CREATE TABLE IF NOT EXISTS sample_status_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sample_id UUID NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  performed_by_user_id UUID REFERENCES users(id),
  performed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_sample_status_log_sample_id ON sample_status_log(sample_id, performed_at);
CREATE INDEX IF NOT EXISTS idx_sample_status_log_performed_at ON sample_status_log(performed_at);
CREATE INDEX IF NOT EXISTS idx_sample_status_log_to_status ON sample_status_log(to_status);

-- The log must never be editable. Application code only ever inserts; these
-- rules make an UPDATE or DELETE a no-op even from a SQL client using the
-- application role, so an accidental or malicious edit cannot rewrite history.
DROP RULE IF EXISTS sample_status_log_no_update ON sample_status_log;
CREATE RULE sample_status_log_no_update AS ON UPDATE TO sample_status_log DO INSTEAD NOTHING;

DROP RULE IF EXISTS sample_status_log_no_delete ON sample_status_log;
CREATE RULE sample_status_log_no_delete AS ON DELETE TO sample_status_log DO INSTEAD NOTHING;

-- Backfill an opening row for every existing sample so the timeline is never
-- empty for samples collected before this migration.
INSERT INTO sample_status_log(sample_id, from_status, to_status, performed_by_user_id, performed_at, notes)
SELECT s.id, NULL, 'COLLECTED', s.collected_by, s.collection_date,
       'Backfilled from sample record when the status log was introduced.'
  FROM samples s
 WHERE NOT EXISTS (SELECT 1 FROM sample_status_log l WHERE l.sample_id = s.id);
