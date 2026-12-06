import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
  ShieldCheck,
  Smartphone,
  UploadCloud,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../services/apiClient';
import type { MedicalReportDetail } from '../types/api';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Badge, Button, Card, Input, ProgressBar } from '../components/ui/Primitives';

const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/x-png',
]);
const MAX_BYTES = 10 * 1024 * 1024;

type UploadStage = 'idle' | 'validating' | 'ocr' | 'extracting' | 'done';

function isAllowedCandidate(candidate: File): { ok: boolean; errorReason?: string; kind: 'pdf' | 'image' } {
  const lower = (candidate.name || '').toLowerCase().trim();
  const mime = (candidate.type || '').toLowerCase().split(';')[0].trim();

  if (
    lower.endsWith('.heic') ||
    lower.endsWith('.heif') ||
    lower.endsWith('.webp') ||
    mime === 'image/heic' ||
    mime === 'image/heif' ||
    mime === 'image/webp'
  ) {
    return {
      ok: false,
      kind: 'image',
      errorReason:
        'HEIC/WebP images are not supported yet. Please save or capture your photo as JPG, JPEG, or PNG.',
    };
  }

  const validExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  const validMime = ALLOWED_MIME_TYPES.has(mime);

  // Mobile/Android content:// pickers may omit extension while supplying MIME type
  const hasAnyExt = /\.[a-z0-9]{2,6}$/i.test(lower);
  if (!validExt && (hasAnyExt || !validMime)) {
    return { ok: false, kind: 'image' };
  }

  const isPdf = lower.endsWith('.pdf') || mime === 'application/pdf';
  return { ok: true, kind: isPdf ? 'pdf' : 'image' };
}

function getActionableUploadError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 413) {
      return `${err.message} Tip: On mobile, reduce camera photo resolution or split multi-page PDFs.`;
    }
    if (err.status === 409) {
      return `${err.message} Open your Dashboard to view the existing report.`;
    }
    if (err.status === 408) {
      return 'Processing took longer than expected for this scan. Please check your connection and try uploading again.';
    }
    if (err.status === 429) {
      return 'Upload limit reached for this hour. Please wait a little before uploading another report.';
    }
    return err.message || fallback;
  }
  if (err instanceof TypeError || (err instanceof Error && /fetch|network/i.test(err.message))) {
    return 'Network error: Unable to reach the MediLens server or the OCR upload connection was interrupted. Please check your internet connection or try a clearer/smaller scan and retry.';
  }
  return fallback;
}

export const UploadReportPage: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [fileKind, setFileKind] = useState<'pdf' | 'image' | null>(null);
  const [previewThumbUrl, setPreviewThumbUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [reportDate, setReportDate] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [stage, setStage] = useState<UploadStage>('idle');

  useEffect(() => {
    return () => {
      if (previewThumbUrl) URL.revokeObjectURL(previewThumbUrl);
    };
  }, [previewThumbUrl]);

  const clearSelectedFile = () => {
    if (previewThumbUrl) URL.revokeObjectURL(previewThumbUrl);
    setFile(null);
    setFileKind(null);
    setPreviewThumbUrl(null);
  };

  const validateAndSetFile = (candidate: File | undefined | null) => {
    setError(null);
    if (!candidate) return;

    const check = isAllowedCandidate(candidate);
    if (!check.ok) {
      setError(check.errorReason || t.upload.errInvalidType);
      clearSelectedFile();
      return;
    }

    if (candidate.size === 0) {
      setError('The selected file is empty (0 bytes). Please choose a valid report file or retake the photo.');
      clearSelectedFile();
      return;
    }

    if (candidate.size > MAX_BYTES) {
      setError(t.upload.errTooLarge);
      clearSelectedFile();
      return;
    }

    if (previewThumbUrl) {
      URL.revokeObjectURL(previewThumbUrl);
    }

    setFile(candidate);
    setFileKind(check.kind);
    if (check.kind === 'image') {
      setPreviewThumbUrl(URL.createObjectURL(candidate));
    } else {
      setPreviewThumbUrl(null);
    }

    if (!title) {
      const cleanTitle = (candidate.name || 'Medical Report').replace(/\.[^.]+$/, '');
      setTitle(cleanTitle || 'Medical Report');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError(t.upload.errInvalidType);
      return;
    }

    setUploading(true);
    setStage('validating');
    setError(null);

    const t1 = window.setTimeout(() => setStage('ocr'), 350);
    const t2 = window.setTimeout(() => setStage('extracting'), 1400);

    try {
      const formData = new FormData();
      formData.append('file', file, file.name || 'report');
      if (title.trim()) formData.append('title', title.trim());
      if (reportDate) formData.append('report_date', reportDate);

      const created = await apiRequest<MedicalReportDetail>('/api/reports/upload', {
        method: 'POST',
        body: formData,
      });
      setStage('done');
      navigate(`/reports/${created.id}`, { replace: true });
    } catch (err) {
      setStage('idle');
      setError(getActionableUploadError(err, t.upload.errUploadFailed));
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setUploading(false);
    }
  };

  const stageSteps: Array<{ key: UploadStage; label: string }> = [
    { key: 'validating', label: 'Validating file format, magic bytes & size' },
    { key: 'ocr', label: 'Detecting PDF/scan type, auto-rotating & running OCR' },
    { key: 'extracting', label: 'Classifying report & extracting clinical findings' },
  ];
  const stageOrder: Record<UploadStage, number> = {
    idle: 0,
    validating: 1,
    ocr: 2,
    extracting: 3,
    done: 4,
  };
  const stageProgress: Record<UploadStage, number> = {
    idle: 0,
    validating: 28,
    ocr: 65,
    extracting: 90,
    done: 100,
  };

  return (
    <AppShell headerTitle={t.upload.title}>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="space-y-2">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-brand hover:underline"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            <span>{t.common.back}</span>
          </Link>
          <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">{t.upload.title}</h1>
          <p className="text-sm text-ink-secondary">{t.upload.subtitle}</p>
        </div>

        <Card padding="lg">
          {error && (
            <Alert tone="error" className="mb-5">
              {error}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                validateAndSetFile(e.dataTransfer.files?.[0]);
              }}
              className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-all sm:px-8 sm:py-10 ${
                dragActive
                  ? 'border-emerald-brand bg-mint-soft/75'
                  : 'border-[#C9D5CE] bg-ivory-paper hover:border-emerald-brand/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                aria-label="Choose medical report file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  validateAndSetFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="sr-only"
              />
              <input
                ref={cameraInputRef}
                type="file"
                aria-label="Take photo of medical report"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  validateAndSetFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="sr-only"
              />

              {file && (
                <button
                  type="button"
                  onClick={clearSelectedFile}
                  className="absolute end-3 top-3 rounded-full border border-[#E3E6E1] bg-white p-1.5 text-ink-muted hover:bg-ivory-soft hover:text-ink-primary"
                  aria-label="Remove selected file"
                >
                  <X className="h-4 w-4" />
                </button>
              )}

              {previewThumbUrl ? (
                <img
                  src={previewThumbUrl}
                  alt="Selected medical report preview"
                  className="mb-4 max-h-44 rounded-xl border border-[#E3E6E1] object-contain shadow-sm"
                />
              ) : (
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-mint-soft text-emerald-brand">
                  {fileKind === 'pdf' ? (
                    <FileText className="h-8 w-8" aria-hidden="true" />
                  ) : (
                    <UploadCloud className="h-8 w-8" aria-hidden="true" />
                  )}
                </div>
              )}

              <p className="max-w-md break-words text-base font-extrabold text-ink-primary">
                {file ? file.name : t.upload.dropTitle}
              </p>
              <p className="mt-1 text-xs text-ink-muted tabular-nums">
                {file
                  ? `${Math.max(0.01, file.size / 1024 / 1024).toFixed(2)} MB • ${
                      fileKind === 'pdf' ? 'PDF Document' : 'Image Photo'
                    }`
                  : `${t.upload.dropHint} (${t.upload.supportedFormats})`}
              </p>

              <div className="mt-5 grid w-full max-w-md gap-3 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="soft"
                  size="md"
                  icon={<FileUp className="h-4 w-4" />}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full"
                >
                  Choose PDF or Image
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  icon={<Camera className="h-4 w-4 text-emerald-brand" />}
                  onClick={() => cameraInputRef.current?.click()}
                  className="w-full"
                >
                  Take Photo (Mobile / Tablet)
                </Button>
              </div>
            </div>

            {uploading && (
              <div
                aria-live="polite"
                className="space-y-3 rounded-2xl border border-mint-border bg-mint-soft/55 p-4 sm:p-5"
              >
                <div className="flex items-center justify-between text-xs font-bold text-teal-deep">
                  <span>Processing Medical Report</span>
                  <Badge tone="teal">
                    {stage === 'validating'
                      ? 'Step 1/3'
                      : stage === 'ocr'
                      ? 'Step 2/3'
                      : 'Step 3/3'}
                  </Badge>
                </div>
                <ProgressBar value={stageProgress[stage]} />
                <ul className="space-y-2 text-xs">
                  {stageSteps.map((step) => {
                    const current = stageOrder[stage];
                    const stepOrd = stageOrder[step.key];
                    const isDone = current > stepOrd;
                    const isActive = current === stepOrd;
                    return (
                      <li key={step.key} className="flex items-center gap-2 text-ink-secondary">
                        {isDone ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                        ) : isActive ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-brand" aria-hidden="true" />
                        ) : (
                          <span className="h-4 w-4 shrink-0 rounded-full border border-[#CFD6CF] bg-white" />
                        )}
                        <span className={isActive ? 'font-bold text-ink-primary' : ''}>
                          {step.label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t.upload.reportTitleLabel}
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.upload.reportTitlePlaceholder}
              />
              <Input
                label={t.upload.reportDateLabel}
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
              />
            </div>

            <Button type="submit" size="lg" loading={uploading} disabled={!file} className="w-full">
              {uploading ? t.upload.uploading : t.upload.uploadBtn}
            </Button>
          </form>
        </Card>

        {/* 3 Clean Guidance / Trust Cards (Matching Reference Layout) */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-2xl border border-[#E3E6E1] bg-white p-4 shadow-card">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
              <Camera className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className="text-xs leading-relaxed text-ink-secondary">{t.upload.guidance1}</p>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-[#E3E6E1] bg-white p-4 shadow-card">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {t.upload.guidance2} Supports lab reports, endoscopy, X-ray, CT, MRI & Android photos.
            </p>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-[#E3E6E1] bg-white p-4 shadow-card">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className="text-xs leading-relaxed text-ink-secondary">{t.upload.guidance3}</p>
          </div>
        </div>
      </div>
    </AppShell>
  );
};
