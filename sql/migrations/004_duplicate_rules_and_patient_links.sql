-- 004: two-tier duplicate handling (brief section 4.1).
--
-- Aadhaar and ABHA hashes carried a GLOBAL partial UNIQUE index, so the same
-- identifier could exist exactly once in the entire programme. Combined with a
-- blanket 409 in the API this meant:
--   * a woman screened at PHC last year could not be registered at Stanley at
--     all -- the second row was physically impossible;
--   * a rescreening round at the same spoke was equally impossible.
-- Neither is acceptable for a multi-round, multi-site screening programme.
--
-- The uniqueness moves from the database into application rules that can
-- express "same spoke within 30 days" versus "different spoke". Lookups stay
-- fast: the indexes remain, they simply stop being UNIQUE. No column is dropped
-- and no row is deleted.

DROP INDEX IF EXISTS idx_patient_identifiers_aadhaar_hash;
CREATE INDEX IF NOT EXISTS idx_patient_identifiers_aadhaar_hash
  ON patient_identifiers(aadhaar_hash) WHERE aadhaar_hash IS NOT NULL;

DROP INDEX IF EXISTS idx_patient_identifiers_abha_hash;
CREATE INDEX IF NOT EXISTS idx_patient_identifiers_abha_hash
  ON patient_identifiers(abha_hash) WHERE abha_hash IS NOT NULL;

-- When the same person is registered at a second spoke the brief requires the
-- two records to be linked rather than merged, so follow-up at either site can
-- see the other's history.
CREATE TABLE IF NOT EXISTS patient_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  linked_patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  link_reason TEXT NOT NULL DEFAULT 'SAME_IDENTIFIER_DIFFERENT_CENTER',
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (patient_id, linked_patient_id),
  CHECK (patient_id <> linked_patient_id)
);
CREATE INDEX IF NOT EXISTS idx_patient_links_patient_id ON patient_links(patient_id);
CREATE INDEX IF NOT EXISTS idx_patient_links_linked_patient_id ON patient_links(linked_patient_id);
