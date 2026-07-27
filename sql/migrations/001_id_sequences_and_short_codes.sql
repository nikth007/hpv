-- 001: race-free daily ID sequences and short centre codes.
--
-- Replaces COUNT(*)-derived sample numbering, which raced between concurrent
-- coordinators, sequentially scanned `samples` on every registration, and was
-- wrong after any deletion. Also gives centres a short code so barcodes match
-- the programme format HPV-[SPOKE_CODE]-[YYYYMMDD]-[NNNN].
--
-- Additive only: no column is dropped and existing sample_id values are left
-- exactly as they are.

ALTER TABLE centers ADD COLUMN IF NOT EXISTS short_code TEXT;

-- Derive a fallback short code from the existing centre code so a new spoke
-- still needs only a database insert, never a code change.
UPDATE centers
   SET short_code = upper(left(regexp_replace(code, '[^A-Za-z0-9]', '', 'g'), 3))
 WHERE short_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_centers_short_code ON centers(short_code) WHERE short_code IS NOT NULL;

-- One counter per (scope, IST calendar date). Allocation is a single
-- INSERT ... ON CONFLICT DO UPDATE ... RETURNING, so concurrent requests are
-- serialised by the primary key and can never receive the same value.
CREATE TABLE IF NOT EXISTS id_sequences (
  scope TEXT NOT NULL,
  seq_date DATE NOT NULL,
  next_value INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, seq_date)
);

-- Seed each scope from what already exists so new IDs never collide with old
-- ones issued today by the previous COUNT(*) scheme.
INSERT INTO id_sequences(scope, seq_date, next_value)
SELECT 'sample:' || s.center_id::text,
       (s.collection_date AT TIME ZONE 'Asia/Kolkata')::date,
       count(*)
  FROM samples s
 GROUP BY s.center_id, (s.collection_date AT TIME ZONE 'Asia/Kolkata')::date
ON CONFLICT (scope, seq_date) DO NOTHING;

INSERT INTO id_sequences(scope, seq_date, next_value)
SELECT 'patient:' || p.center_id::text,
       (p.created_at AT TIME ZONE 'Asia/Kolkata')::date,
       count(*)
  FROM patients p
 WHERE p.center_id IS NOT NULL
 GROUP BY p.center_id, (p.created_at AT TIME ZONE 'Asia/Kolkata')::date
ON CONFLICT (scope, seq_date) DO NOTHING;

INSERT INTO id_sequences(scope, seq_date, next_value)
SELECT 'batch:' || b.source_center_id::text,
       (b.dispatched_at AT TIME ZONE 'Asia/Kolkata')::date,
       count(*)
  FROM dispatch_batches b
 GROUP BY b.source_center_id, (b.dispatched_at AT TIME ZONE 'Asia/Kolkata')::date
ON CONFLICT (scope, seq_date) DO NOTHING;
