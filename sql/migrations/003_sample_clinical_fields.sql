-- 003: Phase-2 clinical detail on the sample (brief section 3.2).
--
-- Clinical indication, referring clinician and previous test history appear in
-- the brief's two-phase registration flow but had no database backing at all.
-- They belong on the sample, not the patient: they describe this screening
-- episode, and a woman rescreened in a later round has different answers.
--
-- All nullable -- Phase 1 must stay completable in 45 seconds at the collection
-- desk, and these are filled in later or not at all.

ALTER TABLE samples ADD COLUMN IF NOT EXISTS clinical_indication TEXT;
ALTER TABLE samples ADD COLUMN IF NOT EXISTS referring_clinician TEXT;
ALTER TABLE samples ADD COLUMN IF NOT EXISTS previous_test_history TEXT;
ALTER TABLE samples ADD COLUMN IF NOT EXISTS clinical_details_updated_at TIMESTAMPTZ;

-- Finding the samples still missing Phase-2 detail is a routine end-of-day task.
CREATE INDEX IF NOT EXISTS idx_samples_clinical_pending
  ON samples(center_id, collection_date)
  WHERE clinical_indication IS NULL;
