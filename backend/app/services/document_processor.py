import gc
import io
import logging
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

import fitz  # PyMuPDF
from fastapi import HTTPException, status
from PIL import Image, UnidentifiedImageError

from app.core.config import Settings
from app.services.image_preprocessor import (
    ImagePreprocessingResult,
    preprocess_image_for_ocr,
)

ALLOWED_MIME_BY_EXT = {
    "pdf": "application/pdf",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
}

EXT_BY_MIME = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/pjpeg": "jpg",
    "image/png": "png",
    "image/x-png": "png",
}

MAX_PDF_PAGES = 20

_ocr_engine = None


def _get_ocr_engine():
    global _ocr_engine
    if _ocr_engine is None:
        from rapidocr_onnxruntime import RapidOCR

        # Bound ONNX threads and detector input dimensions so OCR fits safely within
        # memory-constrained containers (e.g., 512 MB RAM) without OOM kills.
        _ocr_engine = RapidOCR(
            intra_op_num_threads=1,
            inter_op_num_threads=1,
            det_limit_type="max",
            det_limit_side_len=1088,
            max_side_len=1440,
            rec_batch_num=1,
        )
    return _ocr_engine


def is_ocr_ready() -> bool:
    import importlib.util

    return importlib.util.find_spec("rapidocr_onnxruntime") is not None


@dataclass
class ExtractedLine:
    text: str
    page_number: int
    confidence: float
    source_type: str  # digital_pdf | scanned_pdf | photographed_pdf | image_photo


@dataclass
class PageExtractionInfo:
    page_number: int
    source_type: str
    ocr_confidence: float
    char_count: int
    rotation_degrees: int = 0
    deskew_angle: float = 0.0
    perspective_corrected: bool = False
    preprocessing_applied: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "page_number": self.page_number,
            "source_type": self.source_type,
            "ocr_confidence": self.ocr_confidence,
            "char_count": self.char_count,
            "rotation_degrees": self.rotation_degrees,
            "deskew_angle": self.deskew_angle,
            "perspective_corrected": self.perspective_corrected,
            "preprocessing_applied": list(self.preprocessing_applied),
            "warnings": list(self.warnings),
        }


@dataclass
class DocumentExtractionOutput:
    file_type: str
    mime_type: str
    extracted_text: str
    ocr_confidence: float
    extraction_method: str
    warnings: List[str]
    document_type: str = "unknown"
    page_count: int = 1
    lines: List[ExtractedLine] = field(default_factory=list)
    pages_meta: List[PageExtractionInfo] = field(default_factory=list)


def _detect_magic_format(content: bytes) -> Optional[str]:
    stripped = content.lstrip()
    if stripped.startswith(b"%PDF"):
        return "pdf"
    if content.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return "webp"
    if len(content) >= 12 and content[4:8] == b"ftyp":
        brand = content[8:12].lower()
        if brand in (b"heic", b"heix", b"hevc", b"mif1", b"msf1"):
            return "heic"
    return None


def validate_uploaded_document(
    filename: str,
    content: bytes,
    settings: Settings,
    content_type: Optional[str] = None,
) -> Tuple[str, str]:
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty. Please select a readable PDF, JPG, or PNG report.",
        )

    if len(content) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=(
                f"File exceeds the {settings.max_upload_mb} MB upload limit. "
                "Please compress the image or upload fewer pages."
            ),
        )

    clean_name = (filename or "").strip()
    ext = clean_name.rsplit(".", 1)[-1].lower() if "." in clean_name else ""
    mime_norm = (content_type or "").split(";")[0].strip().lower()
    magic = _detect_magic_format(content)

    if ext:
        if ext not in ALLOWED_MIME_BY_EXT:
            if magic in ("heic", "webp") or ext in ("heic", "heif", "webp"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="HEIC/WebP images are not supported yet. Please convert or save the photo as JPG, JPEG, or PNG.",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported file type. Please upload a PDF, JPG, JPEG, or PNG medical report.",
            )
    else:
        # Android content:// pickers sometimes omit filename extensions while providing MIME/magic bytes
        ext = EXT_BY_MIME.get(mime_norm, "") or (magic if magic in ALLOWED_MIME_BY_EXT else "")
        if not ext:
            if magic in ("heic", "webp"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="HEIC/WebP images are not supported yet. Please convert or save the photo as JPG, JPEG, or PNG.",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Could not verify file format. Supported formats: PDF, JPG, JPEG, PNG.",
            )

    # Magic-byte verification so renamed executables/text/corrupted files are rejected safely
    if ext == "pdf" and magic != "pdf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match a valid PDF document. Please re-export or upload a valid PDF.",
        )
    if ext in ("jpg", "jpeg") and magic != "jpg":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match a valid JPEG image. If this is HEIC/WebP, convert it to JPG or PNG.",
        )
    if ext == "png" and magic != "png":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match a valid PNG image.",
        )

    return ext, ALLOWED_MIME_BY_EXT[ext]


def _group_ocr_boxes_into_lines(
    ocr_result, page_number: int = 1, source_type: str = "image_photo"
) -> Tuple[str, float, List[ExtractedLine]]:
    """
    Reconstruct horizontal rows from RapidOCR bounding boxes while preserving
    per-line OCR confidence and page provenance.
    """
    if not ocr_result:
        return "", 0.0, []

    items = []
    confidences = []
    for entry in ocr_result:
        box, text, conf = entry[0], str(entry[1]).strip(), float(entry[2])
        if not text:
            continue
        ys = [pt[1] for pt in box]
        xs = [pt[0] for pt in box]
        y_center = sum(ys) / len(ys)
        x_left = min(xs)
        height = max(ys) - min(ys)
        items.append((y_center, x_left, max(height, 12.0), text, conf))
        confidences.append(conf)

    if not items:
        return "", 0.0, []

    items.sort(key=lambda it: (it[0], it[1]))
    lines: List[List[Tuple[float, float, str, float]]] = []
    for y_center, x_left, height, text, conf in items:
        placed = False
        for line in lines:
            ref_y = line[0][0]
            if abs(y_center - ref_y) <= height * 0.65:
                line.append((y_center, x_left, text, conf))
                placed = True
                break
        if not placed:
            lines.append([(y_center, x_left, text, conf)])

    formatted_lines: List[str] = []
    extracted_lines: List[ExtractedLine] = []
    for line in lines:
        line.sort(key=lambda tok: tok[1])
        line_text = "  ".join(tok[2] for tok in line)
        line_conf = round(sum(tok[3] for tok in line) / len(line), 3)
        formatted_lines.append(line_text)
        extracted_lines.append(
            ExtractedLine(
                text=line_text,
                page_number=page_number,
                confidence=line_conf,
                source_type=source_type,
            )
        )

    avg_conf = sum(confidences) / len(confidences) if confidences else 0.0
    return "\n".join(formatted_lines), round(avg_conf, 3), extracted_lines


def _ocr_score(text: str, conf: float) -> float:
    alpha_num = len(re.findall(r"[A-Za-z0-9]", text))
    return alpha_num * max(conf, 0.05)


def _run_ocr_on_image_bytes(
    img_bytes: bytes,
    page_number: int = 1,
    source_type_hint: str = "image_photo",
) -> Tuple[str, float, List[ExtractedLine], ImagePreprocessingResult]:
    try:
        with Image.open(io.BytesIO(img_bytes)) as img:
            img.verify()
    except (UnidentifiedImageError, Exception):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image file appears corrupted or unreadable. Please re-capture or upload a clearer JPG/PNG.",
        )

    engine = _get_ocr_engine()
    try:
        prep = preprocess_image_for_ocr(img_bytes, ocr_engine=engine)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image could not be decoded for OCR processing. Please upload a standard JPG or PNG.",
        )

    effective_source = source_type_hint
    if source_type_hint == "scanned_pdf" and prep.photographed_appearance:
        effective_source = "photographed_pdf"

    res_prep, _ = engine(prep.processed_png_bytes)
    txt_prep, conf_prep, lines_prep = _group_ocr_boxes_into_lines(
        res_prep, page_number=page_number, source_type=effective_source
    )

    # Guardrail: if no geometric orientation/perspective/major-skew change was needed AND
    # the preprocessed pass yielded low confidence or sparse text, compare against the
    # EXIF-upright unenhanced image and keep whichever produced stronger OCR.
    needs_geometric = (
        prep.rotation_degrees != 0
        or prep.perspective_corrected
        or abs(prep.deskew_angle) >= 1.5
    )
    if not needs_geometric and (conf_prep < 0.78 or len(txt_prep.strip()) < 40):
        res_raw, _ = engine(prep.exif_upright_png_bytes)
        txt_raw, conf_raw, lines_raw = _group_ocr_boxes_into_lines(
            res_raw, page_number=page_number, source_type=effective_source
        )
        if _ocr_score(txt_raw, conf_raw) > _ocr_score(txt_prep, conf_prep) * 1.04:
            return txt_raw, conf_raw, lines_raw, prep

    return txt_prep, conf_prep, lines_prep, prep


def _page_has_extractable_text(page: fitz.Page, text: str) -> bool:
    stripped = text.strip()
    if len(stripped) < 40:
        return False
    # Require meaningful alphanumeric content rather than isolated symbols/watermarks
    alnum = len(re.findall(r"[A-Za-z0-9]", stripped))
    if alnum < 25:
        return False

    # If the page is dominated by a single large embedded image (e.g., photographed scan with tiny header/watermark)
    # and text has fewer than 120 alnum chars, treat as image/scanned so we don't miss the photographed body.
    images = page.get_images(full=True)
    if images and alnum < 120:
        page_area = max(page.rect.width * page.rect.height, 1.0)
        for img_info in images:
            xref = img_info[0]
            try:
                rects = page.get_image_rects(xref)
                for r in rects:
                    if (r.width * r.height) / page_area >= 0.45:
                        return False
            except Exception:
                continue
    return True


def _render_pdf_page_high_res(page: fitz.Page) -> bytes:
    """Render a PDF page at OCR-optimal resolution (~180 DPI, bounded to 1440 px max edge)."""
    rect = page.rect
    max_pt = max(rect.width, rect.height, 1.0)
    # 180 DPI = 180/72 = 2.5x, capped so longest edge <= 1440 px for 512 MB RAM safety
    scale = min(180.0 / 72.0, 1440.0 / max_pt)
    scale = max(scale, 1.4)
    pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
    try:
        return pix.tobytes("png")
    finally:
        del pix


def _pdf_page_has_photo_hint(page: fitz.Page) -> bool:
    """Inspect embedded PDF images for JPEG photo encodings or full-page photographic scans."""
    try:
        images = page.get_images(full=True)
        for img_info in images:
            xref = img_info[0]
            base_img = page.parent.extract_image(xref)
            if base_img:
                ext = str(base_img.get("ext", "")).lower()
                width = int(base_img.get("width", 0))
                height = int(base_img.get("height", 0))
                if ext in ("jpeg", "jpg") and max(width, height) >= 500:
                    return True
    except Exception:
        pass
    return False


def extract_document_text(ext: str, mime_type: str, content: bytes) -> DocumentExtractionOutput:
    warnings: List[str] = []

    if ext == "pdf":
        try:
            doc = fitz.open(stream=content, filetype="pdf")
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="PDF file is corrupted or cannot be opened. Please check the file and try again.",
            )

        try:
            if getattr(doc, "needs_pass", False) or getattr(doc, "is_encrypted", False):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="This PDF is password-protected. Please unlock or export an unencrypted PDF before uploading.",
                )

            if doc.page_count == 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="PDF document contains no pages.",
                )

            total_pages = doc.page_count
            pages_to_process = min(total_pages, MAX_PDF_PAGES)
            if total_pages > MAX_PDF_PAGES:
                warnings.append(
                    f"Document has {total_pages} pages; only the first {MAX_PDF_PAGES} pages were processed."
                )

            all_page_texts: List[str] = []
            all_lines: List[ExtractedLine] = []
            pages_meta: List[PageExtractionInfo] = []
            page_source_types: List[str] = []
            ocr_confs: List[float] = []
            digital_confs: List[float] = []

            for idx in range(pages_to_process):
                page_num = idx + 1
                page = doc[idx]
                raw_page_text = page.get_text("text", sort=True) or ""

                if _page_has_extractable_text(page, raw_page_text):
                    cleaned_page_text = raw_page_text.strip()
                    all_page_texts.append(cleaned_page_text)
                    for ln in cleaned_page_text.splitlines():
                        if ln.strip():
                            all_lines.append(
                                ExtractedLine(
                                    text=ln.strip(),
                                    page_number=page_num,
                                    confidence=0.95,
                                    source_type="digital_pdf",
                                )
                            )
                    page_source_types.append("digital_pdf")
                    digital_confs.append(0.95)
                    pages_meta.append(
                        PageExtractionInfo(
                            page_number=page_num,
                            source_type="digital_pdf",
                            ocr_confidence=0.95,
                            char_count=len(cleaned_page_text),
                        )
                    )
                else:
                    # Scanned or photographed page embedded in PDF -> bounded render + preprocessing + OCR
                    png_bytes = _render_pdf_page_high_res(page)
                    photo_hint = _pdf_page_has_photo_hint(page)
                    hint_type = "photographed_pdf" if photo_hint else "scanned_pdf"
                    txt, conf, page_lines, prep = _run_ocr_on_image_bytes(
                        png_bytes, page_number=page_num, source_type_hint=hint_type
                    )
                    del png_bytes
                    effective_type = (
                        "photographed_pdf"
                        if (photo_hint or prep.photographed_appearance)
                        else "scanned_pdf"
                    )
                    for pl in page_lines:
                        pl.source_type = effective_type

                    page_warnings = list(prep.warnings)
                    if not txt.strip():
                        page_warnings.append(
                            f"Page {page_num} had no clearly readable text after OCR."
                        )
                    elif conf < 0.72:
                        page_warnings.append(
                            f"Page {page_num} OCR confidence is low ({round(conf * 100)}%); verify values carefully."
                        )
                    warnings.extend(page_warnings)

                    if txt.strip():
                        all_page_texts.append(txt)
                        all_lines.extend(page_lines)
                        ocr_confs.append(conf)

                    page_source_types.append(effective_type)
                    pages_meta.append(
                        PageExtractionInfo(
                            page_number=page_num,
                            source_type=effective_type,
                            ocr_confidence=conf,
                            char_count=len(txt.strip()),
                            rotation_degrees=prep.rotation_degrees,
                            deskew_angle=prep.deskew_angle,
                            perspective_corrected=prep.perspective_corrected,
                            preprocessing_applied=prep.preprocessing_applied,
                            warnings=page_warnings,
                        )
                    )
                    del prep
                    gc.collect()

            unique_types = set(page_source_types)
            if unique_types == {"digital_pdf"}:
                doc_type = "digital_pdf"
                method = "pymupdf_text"
            elif unique_types == {"photographed_pdf"}:
                doc_type = "photographed_pdf"
                method = "pymupdf_rendered_ocr"
            elif unique_types == {"scanned_pdf"}:
                doc_type = "scanned_pdf"
                method = "pymupdf_rendered_ocr"
            elif "digital_pdf" in unique_types:
                doc_type = "mixed_pdf"
                method = "pymupdf_hybrid_ocr"
            else:
                doc_type = "photographed_pdf" if "photographed_pdf" in unique_types else "scanned_pdf"
                method = "pymupdf_rendered_ocr"

            combined = "\n".join(all_page_texts).strip()
            if not combined:
                warnings.append(
                    "No readable text was found in this PDF. It may be blank, too blurry, or handwriting-only."
                )
                return DocumentExtractionOutput(
                    file_type=ext,
                    mime_type=mime_type,
                    extracted_text="",
                    ocr_confidence=0.15,
                    extraction_method="pymupdf_ocr_empty",
                    warnings=list(dict.fromkeys(warnings)),
                    document_type=doc_type,
                    page_count=total_pages,
                    lines=[],
                    pages_meta=pages_meta,
                )

            all_confs = ocr_confs + digital_confs
            avg_conf = round(sum(all_confs) / len(all_confs), 3) if all_confs else 0.95
            return DocumentExtractionOutput(
                file_type=ext,
                mime_type=mime_type,
                extracted_text=combined,
                ocr_confidence=avg_conf,
                extraction_method=method,
                warnings=list(dict.fromkeys(warnings)),
                document_type=doc_type,
                page_count=total_pages,
                lines=all_lines,
                pages_meta=pages_meta,
            )
        finally:
            doc.close()

    # Direct Image upload (JPG / JPEG / PNG)
    extracted, conf, img_lines, prep = _run_ocr_on_image_bytes(
        content, page_number=1, source_type_hint="image_photo"
    )
    warnings.extend(prep.warnings)
    page_meta = PageExtractionInfo(
        page_number=1,
        source_type="image_photo",
        ocr_confidence=conf,
        char_count=len(extracted.strip()),
        rotation_degrees=prep.rotation_degrees,
        deskew_angle=prep.deskew_angle,
        perspective_corrected=prep.perspective_corrected,
        preprocessing_applied=prep.preprocessing_applied,
        warnings=list(prep.warnings),
    )

    if not extracted.strip():
        warnings.append(
            "No readable medical text was detected in this image. Please upload a clearer, well-lit photo."
        )
        return DocumentExtractionOutput(
            file_type=ext,
            mime_type=mime_type,
            extracted_text="",
            ocr_confidence=0.15,
            extraction_method="rapidocr_empty",
            warnings=list(dict.fromkeys(warnings)),
            document_type="image_photo",
            page_count=1,
            lines=[],
            pages_meta=[page_meta],
        )

    if conf < 0.72:
        warnings.append(
            "Image OCR confidence is moderate or low; verify extracted text and numbers carefully."
        )

    return DocumentExtractionOutput(
        file_type=ext,
        mime_type=mime_type,
        extracted_text=extracted,
        ocr_confidence=conf,
        extraction_method="rapidocr_preprocessed",
        warnings=list(dict.fromkeys(warnings)),
        document_type="image_photo",
        page_count=1,
        lines=img_lines,
        pages_meta=[page_meta],
    )
