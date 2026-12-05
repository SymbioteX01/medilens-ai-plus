import io
from dataclasses import dataclass
from typing import List, Optional, Tuple

import fitz  # PyMuPDF
from fastapi import HTTPException, status
from PIL import Image

from app.core.config import Settings

ALLOWED_MIME_BY_EXT = {
    "pdf": "application/pdf",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
}

_ocr_engine = None


def _get_ocr_engine():
    global _ocr_engine
    if _ocr_engine is None:
        from rapidocr_onnxruntime import RapidOCR

        _ocr_engine = RapidOCR()
    return _ocr_engine


def is_ocr_ready() -> bool:
    import importlib.util

    return importlib.util.find_spec("rapidocr_onnxruntime") is not None


@dataclass
class DocumentExtractionOutput:
    file_type: str
    mime_type: str
    extracted_text: str
    ocr_confidence: float
    extraction_method: str
    warnings: List[str]


def validate_uploaded_document(
    filename: str, content: bytes, settings: Settings
) -> Tuple[str, str]:
    if not filename or "." not in filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid filename. Supported formats: PDF, JPG, JPEG, PNG.",
        )

    ext = filename.rsplit(".", 1)[-1].lower()
    if ext not in ALLOWED_MIME_BY_EXT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Please upload PDF, JPG, JPEG, or PNG.",
        )

    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    if len(content) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {settings.max_upload_mb} MB limit.",
        )

    # Magic-byte verification so renamed executables/text files are rejected safely
    if ext == "pdf" and not content.lstrip().startswith(b"%PDF"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match a valid PDF document.",
        )
    if ext in ("jpg", "jpeg") and not content.startswith(b"\xff\xd8\xff"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match a valid JPEG image.",
        )
    if ext == "png" and not content.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match a valid PNG image.",
        )

    return ext, ALLOWED_MIME_BY_EXT[ext]


def _group_ocr_boxes_into_lines(ocr_result) -> Tuple[str, float]:
    """
    Reconstruct horizontal table rows from RapidOCR bounding boxes so lab test names,
    values, units, and reference ranges stay aligned on the same line.
    """
    if not ocr_result:
        return "", 0.0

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
        items.append((y_center, x_left, max(height, 12.0), text))
        confidences.append(conf)

    if not items:
        return "", 0.0

    items.sort(key=lambda it: (it[0], it[1]))
    lines: List[List[Tuple[float, float, str]]] = []
    for y_center, x_left, height, text in items:
        placed = False
        for line in lines:
            ref_y = line[0][0]
            if abs(y_center - ref_y) <= height * 0.65:
                line.append((y_center, x_left, text))
                placed = True
                break
        if not placed:
            lines.append([(y_center, x_left, text)])

    formatted_lines = []
    for line in lines:
        line.sort(key=lambda tok: tok[1])
        formatted_lines.append("  ".join(tok[2] for tok in line))

    avg_conf = sum(confidences) / len(confidences) if confidences else 0.0
    return "\n".join(formatted_lines), round(avg_conf, 3)


def _run_ocr_on_image_bytes(img_bytes: bytes) -> Tuple[str, float]:
    try:
        with Image.open(io.BytesIO(img_bytes)) as img:
            rgb = img.convert("RGB")
            buf = io.BytesIO()
            rgb.save(buf, format="PNG")
            png_bytes = buf.getvalue()
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image file appears corrupted or unreadable.",
        )

    engine = _get_ocr_engine()
    result, _ = engine(png_bytes)
    return _group_ocr_boxes_into_lines(result)


def extract_document_text(ext: str, mime_type: str, content: bytes) -> DocumentExtractionOutput:
    warnings: List[str] = []

    if ext == "pdf":
        try:
            doc = fitz.open(stream=content, filetype="pdf")
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="PDF file is corrupted or cannot be opened.",
            )

        if doc.page_count == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="PDF document contains no pages.",
            )

        page_texts = []
        max_pages = min(doc.page_count, 10)
        if doc.page_count > 10:
            warnings.append("Only the first 10 pages were processed.")

        for idx in range(max_pages):
            page_texts.append(doc[idx].get_text("text", sort=True))

        combined = "\n".join(page_texts).strip()
        if len(combined) >= 40:
            return DocumentExtractionOutput(
                file_type=ext,
                mime_type=mime_type,
                extracted_text=combined,
                ocr_confidence=0.95,
                extraction_method="pymupdf_text",
                warnings=warnings,
            )

        # Fallback: scanned PDF — render pages and run RapidOCR
        ocr_pages = []
        confs = []
        for idx in range(min(max_pages, 5)):
            pix = doc[idx].get_pixmap(dpi=200)
            txt, conf = _run_ocr_on_image_bytes(pix.tobytes("png"))
            if txt:
                ocr_pages.append(txt)
                confs.append(conf)

        if not ocr_pages:
            warnings.append(
                "No readable text was found in this PDF. It may be blank or too blurry."
            )
            return DocumentExtractionOutput(
                file_type=ext,
                mime_type=mime_type,
                extracted_text="",
                ocr_confidence=0.15,
                extraction_method="pymupdf_ocr_empty",
                warnings=warnings,
            )

        avg_conf = sum(confs) / len(confs)
        return DocumentExtractionOutput(
            file_type=ext,
            mime_type=mime_type,
            extracted_text="\n".join(ocr_pages),
            ocr_confidence=round(avg_conf, 3),
            extraction_method="pymupdf_rendered_ocr",
            warnings=warnings,
        )

    # Image upload (JPG / JPEG / PNG)
    extracted, conf = _run_ocr_on_image_bytes(content)
    if not extracted.strip():
        warnings.append(
            "No readable medical text was detected in this image. Please upload a clearer photo."
        )
        return DocumentExtractionOutput(
            file_type=ext,
            mime_type=mime_type,
            extracted_text="",
            ocr_confidence=0.15,
            extraction_method="rapidocr_empty",
            warnings=warnings,
        )

    if conf < 0.72:
        warnings.append(
            "Image OCR confidence is moderate or low; verify extracted numbers carefully."
        )

    return DocumentExtractionOutput(
        file_type=ext,
        mime_type=mime_type,
        extracted_text=extracted,
        ocr_confidence=conf,
        extraction_method="rapidocr",
        warnings=warnings,
    )
