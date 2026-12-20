-- MediLens AI+ Medical Evidence Explorer Saved References Migration
-- Target: Supabase PostgreSQL (additive only; non-destructive)

CREATE TABLE IF NOT EXISTS public.saved_evidence_references (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  report_id UUID REFERENCES public.reports(id) ON DELETE SET NULL,
  source_id TEXT NOT NULL,
  concept TEXT NOT NULL,
  claim_text TEXT,
  evidence_quality TEXT NOT NULL DEFAULT 'limited_supporting_evidence',
  notes TEXT,
  source_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saved_evidence_user_created
  ON public.saved_evidence_references(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_saved_evidence_user_concept
  ON public.saved_evidence_references(user_id, concept);

ALTER TABLE public.saved_evidence_references ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'saved_evidence_references'
      AND policyname = 'Users manage own saved evidence'
  ) THEN
    CREATE POLICY "Users manage own saved evidence"
      ON public.saved_evidence_references FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;
