import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { UploadReportPage } from './UploadReportPage';
import { ReportDetailPage } from './ReportDetailPage';

vi.mock('../services/apiClient', async () => {
  const actual = await vi.importActual<typeof import('../services/apiClient')>('../services/apiClient');
  return {
    ...actual,
    apiRequest: vi.fn(),
    apiDownloadBlob: vi.fn(),
  };
});

import { apiDownloadBlob, apiRequest, ApiError } from '../services/apiClient';

const mockedApiRequest = vi.mocked(apiRequest);
const mockedApiDownloadBlob = vi.mocked(apiDownloadBlob);

function renderWithProviders(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <LanguageProvider>
        <AuthProvider>{ui}</AuthProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe('Scanned & Photographed Medical Report Frontend Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-preview');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-preview');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    }
  });

  it('supports Android extensionless image upload, mobile camera input, HEIC error, and actionable API errors', async () => {
    mockedApiRequest.mockRejectedValueOnce(
      new ApiError('File content does not match a valid JPEG image.', 400),
    );

    renderWithProviders(<UploadReportPage />);

    // Dedicated mobile/tablet camera input exists with environment capture
    const cameraInput = screen.getByLabelText('Take photo of medical report') as HTMLInputElement;
    expect(cameraInput).toHaveAttribute('capture', 'environment');

    // Unsupported HEIC shows actionable conversion message
    const fileInput = screen.getByLabelText('Choose medical report file') as HTMLInputElement;
    const heicFile = new File(['ftypheic'], 'scan.heic', { type: 'image/heic' });
    fireEvent.change(fileInput, { target: { files: [heicFile] } });
    expect(await screen.findByText(/HEIC\/WebP images are not supported yet/i)).toBeInTheDocument();

    // Android content:// picker file with no extension + image/jpeg MIME is accepted
    const androidPhoto = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'document', {
      type: 'image/jpeg',
    });
    fireEvent.change(fileInput, { target: { files: [androidPhoto] } });
    expect(await screen.findByText('document')).toBeInTheDocument();

    // Submit triggers progress indicator and displays actionable backend error
    const submitBtn = screen.getByRole('button', { name: /Analyze Report Safely/i });
    fireEvent.click(submitBtn);
    expect(await screen.findByText(/File content does not match a valid JPEG image/i)).toBeInTheDocument();

    // Mobile-downloaded scanned PDF with spaces and parentheses in filename (e.g. 53908 (2).pdf)
    const mobilePdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], '53908 (2).pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [mobilePdf] } });
    expect(await screen.findByText('53908 (2).pdf')).toBeInTheDocument();
  });

  it('displays detected document type, gastroscopy sections, uncertain OCR highlight, inline correction, and separated explanation', async () => {
    const initialReport = {
      id: 'rep-gastro-1',
      title: 'Gastroscopy Photo Report',
      file_name: 'gastro.jpg',
      file_type: 'jpg',
      document_type: 'photographed_pdf',
      report_category: 'upper_gi_endoscopy',
      report_category_label: 'Upper GI Endoscopy / Gastroscopy',
      page_count: 1,
      report_date: '2026-11-18',
      extraction_confidence: 0.68,
      extraction_status: 'needs_review' as const,
      measurements_count: 0,
      sections_count: 2,
      has_explanation: false,
      created_at: '2026-12-06T09:00:00Z',
      patient_label: null,
      raw_extracted_text: 'Oesophagus: Normal\nStomach: M1ld antral erythema',
      uncertainty_reasons: ['1 extracted clinical section(s) have low OCR confidence.'],
      structured_sections: [
        {
          id: 'sec-oes',
          section_key: 'oesophagus_findings',
          section_label: 'Oesophagus Findings',
          extracted_value: 'Normal mucosa',
          original_text: 'Oesophagus: Normal mucosa',
          confidence: 0.92,
          page_number: 1,
          verification_status: 'verified',
          is_uncertain: false,
          uncertainty_reason: null,
          clinical_terms: [],
        },
        {
          id: 'sec-sto',
          section_key: 'stomach_findings',
          section_label: 'Stomach Findings',
          extracted_value: 'M1ld antral erythema',
          original_text: 'Stomach: M1ld antral erythema',
          confidence: 0.56,
          page_number: 1,
          verification_status: 'uncertain',
          is_uncertain: true,
          uncertainty_reason: 'Low OCR confidence (56%) on page 1; verify against original document.',
          clinical_terms: ['Erythema (mucosal redness)'],
        },
      ],
      measurements: [],
      explanation: null,
    };

    const correctedReport = {
      ...initialReport,
      extraction_confidence: 0.94,
      extraction_status: 'verified' as const,
      uncertainty_reasons: [],
      structured_sections: [
        initialReport.structured_sections[0],
        {
          ...initialReport.structured_sections[1],
          extracted_value: 'Mild antral erythema',
          confidence: 0.95,
          verification_status: 'user_corrected',
          is_uncertain: false,
          uncertainty_reason: null,
        },
      ],
    };

    const generatedExplanation = {
      id: 'exp-1',
      report_id: 'rep-gastro-1',
      language: 'en' as const,
      summary: 'Educational summary of your upper GI endoscopy findings.',
      key_takeaways: ['Oesophagus mucosa was documented as normal.'],
      measurement_notes: [],
      section_notes: [
        {
          section_label: 'Stomach Findings',
          documented_finding: 'Mild antral erythema',
          plain_explanation: 'Mild redness in the lower stomach lining was noted.',
          terminology_explained: 'Erythema means redness.',
          uncertainty_note: null,
        },
      ],
      terminology_glossary: [
        {
          term: 'Antral erythema',
          simple_meaning: 'Redness in the lower stomach lining.',
          context_in_report: 'Stomach Findings',
        },
      ],
      questions_for_doctor: ['Does this finding require follow-up or H. pylori review?'],
      limitations_and_uncertainty: 'A qualified clinician must interpret these findings.',
      disclaimer: 'Educational only.',
      sources: [],
      created_at: '2026-12-06T09:05:00Z',
    };

    mockedApiRequest.mockImplementation(async (path, options) => {
      if (path.startsWith('/api/reports/rep-gastro-1?')) {
        return initialReport;
      }
      if (path === '/api/reports/rep-gastro-1/fields' && options?.method === 'PATCH') {
        return correctedReport;
      }
      if (path === '/api/reports/rep-gastro-1/explain' && options?.method === 'POST') {
        return generatedExplanation;
      }
      return {};
    });
    mockedApiDownloadBlob.mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }));

    renderWithProviders(
      <Routes>
        <Route path="/reports/:reportId" element={<ReportDetailPage />} />
      </Routes>,
      ['/reports/rep-gastro-1'],
    );

    // Detected document type & category badges
    expect(await screen.findByText('Photographed Document in PDF')).toBeInTheDocument();
    expect(screen.getByText('Upper GI Endoscopy / Gastroscopy')).toBeInTheDocument();

    // Uncertain OCR section shows original OCR text alongside extracted value
    expect(screen.getByText('Original OCR Text:')).toBeInTheDocument();
    expect(screen.getByText('Stomach: M1ld antral erythema')).toBeInTheDocument();

    // User opens Verify & Correct, edits uncertain finding, and saves
    fireEvent.click(screen.getByRole('button', { name: /Verify & Correct/i }));
    const stomachInput = screen.getByLabelText('Edit Stomach Findings') as HTMLTextAreaElement;
    fireEvent.change(stomachInput, { target: { value: 'Mild antral erythema' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Corrections & Verify/i }));

    await waitFor(() => {
      expect(screen.getByText(/Corrections saved and findings marked verified/i)).toBeInTheDocument();
    });

    // Generate AI explanation and verify separated Documented Findings vs Plain-Language Explanation
    fireEvent.click(screen.getByRole('button', { name: /Generate Simple Explanation/i }));
    expect(await screen.findByText('Documented Findings vs. Plain-Language Explanation')).toBeInTheDocument();
    expect(screen.getByText('Documented in Report')).toBeInTheDocument();
    expect(screen.getByText('AI Plain-Language Explanation')).toBeInTheDocument();
    expect(screen.getByText('Medical Terms Explained')).toBeInTheDocument();
  });
});
