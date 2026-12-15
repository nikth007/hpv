-- 005: NHM HIS interoperability -- every woman is keyed on her HIS UHID.
--
-- Every patient already has a UHID in NHM HIS, so the screening module carries
-- it on the patient record and is matched on it before Aadhaar or ABHA.
--
-- The programme keeps one patient row per centre (records at two spokes are
-- linked through patient_links, see 004), so a UHID is unique per centre, not
-- globally: the same UHID may appear once at Stanley and once at KMC, linked.
--
-- his_visit_id carries the HIS visit / encounter the sample was taken in, so a
-- result sent back to HIS lands on the right encounter.
--
-- lib/db.ts applies the same statements at runtime if they are missing, so a
-- deployment that has not run db:init yet still works. Additive only.

ALTER TABLE patients ADD COLUMN IF NOT EXISTS uhid TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_uhid_center ON patients(uhid, center_id) WHERE uhid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_patients_uhid ON patients(uhid) WHERE uhid IS NOT NULL;

ALTER TABLE samples ADD COLUMN IF NOT EXISTS his_visit_id TEXT;
