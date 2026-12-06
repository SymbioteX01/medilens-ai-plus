-- MediLens AI+ Scanned & Photographed Medical Report Intelligence Migration
-- Target: Supabase PostgreSQL (preserves all existing RLS policies on these tables)

ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS report_category TEXT NOT NULL DEFAULT 'other_clinical',
  ADD COLUMN IF NOT EXISTS report_category_label TEXT,
  ADD COLUMN IF NOT EXISTS page_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS document_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS structured_sections JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.extracted_measurements
  ADD COLUMN IF NOT EXISTS original_text TEXT,
  ADD COLUMN IF NOT EXISTS page_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'needs_review';

ALTER TABLE public.report_explanations
  ADD COLUMN IF NOT EXISTS section_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS terminology_glossary JSONB NOT NULL DEFAULT '[]'::jsonb;
