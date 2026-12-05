import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, FileUp, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../services/apiClient';
import type { MedicalReportDetail } from '../types/api';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Button, Card, Input } from '../components/ui/Primitives';

const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];
const MAX_BYTES = 10 * 1024 * 1024;

export const UploadReportPage: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [reportDate, setReportDate] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const validateAndSetFile = (candidate: File | undefined | null) => {
    setError(null);
    if (!candidate) return;
    const lower = candidate.name.toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!validExt) {
      setError(t.upload.errInvalidType);
      setFile(null);
      return;
    }
    if (candidate.size > MAX_BYTES || candidate.size === 0) {
      setError(t.upload.errTooLarge);
      setFile(null);
      return;
    }
    setFile(candidate);
    if (!title) {
      setTitle(candidate.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError(t.upload.errInvalidType);
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (title.trim()) formData.append('title', title.trim());
      if (reportDate) formData.append('report_date', reportDate);

      const created = await apiRequest<MedicalReportDetail>('/api/reports/upload', {
        method: 'POST',
        body: formData,
      });
      navigate(`/reports/${created.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.upload.errUploadFailed);
    } finally {
      setUploading(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">{t.upload.title}</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">{t.upload.subtitle}</p>
        </div>

        <Card padding="lg">
          {error && (
            <Alert tone="error" className="mb-5">
              {error}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <label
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
              className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                dragActive
                  ? 'border-teal-deep bg-teal-tint/60'
                  : 'border-[#CFC7B5] bg-ivory-soft/50 hover:border-teal-deep/60'
              }`}
            >
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => validateAndSetFile(e.target.files?.[0])}
                className="sr-only"
              />
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-tint text-teal-deep">
                <FileUp className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="text-base font-bold text-ink-primary">
                {file ? file.name : t.upload.dropTitle}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {file
                  ? `${(file.size / 1024 / 1024).toFixed(2)} MB`
                  : `${t.upload.dropHint} (${t.upload.supportedFormats})`}
              </p>
            </label>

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

            <div className="rounded-2xl border border-[#E5DFD2] bg-ivory-soft/70 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-teal-deep">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Upload Guidance</span>
              </div>
              <ul className="space-y-1.5 text-xs text-ink-secondary">
                {[t.upload.guidance1, t.upload.guidance2, t.upload.guidance3].map((g, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-deep" aria-hidden="true" />
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
            </div>

            <Button type="submit" size="lg" loading={uploading} disabled={!file} className="w-full">
              {uploading ? t.upload.uploading : t.upload.uploadBtn}
            </Button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
};
