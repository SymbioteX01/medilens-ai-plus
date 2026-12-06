import io
from dataclasses import dataclass, field
from typing import Any, Callable, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageOps


MAX_WORKING_DIMENSION = 1440
ORIENTATION_DETECT_MAX_DIM = 900
MIN_READABLE_WIDTH = 900
BLUR_VARIANCE_LOW_THRESHOLD = 45.0


@dataclass
class ImagePreprocessingResult:
    processed_png_bytes: bytes
    exif_upright_png_bytes: bytes
    rotation_degrees: int
    exif_transposed: bool
    deskew_angle: float
    perspective_corrected: bool
    photographed_appearance: bool
    blur_score: float
    preprocessing_applied: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)


def _encode_png(bgr_or_gray: np.ndarray) -> bytes:
    ok, buf = cv2.imencode(".png", bgr_or_gray)
    if not ok:
        raise ValueError("Failed to encode image as PNG.")
    return buf.tobytes()


def _load_exif_upright_bgr(img_bytes: bytes) -> Tuple[np.ndarray, bool, bool]:
    """Load image bytes with Pillow, apply EXIF orientation, and detect camera EXIF hints."""
    with Image.open(io.BytesIO(img_bytes)) as img:
        exif = img.getexif() if hasattr(img, "getexif") else None
        orientation = exif.get(274, 1) if exif else 1
        # Camera metadata tags: Make (271), Model (272), ExposureTime (33434), FNumber (33437), ISOSpeed (34855)
        has_camera_exif = bool(
            exif and any(tag in exif for tag in (271, 272, 33434, 33437, 34855))
        )
        transposed_img = ImageOps.exif_transpose(img)
        exif_transposed = orientation not in (None, 1)
        rgb = transposed_img.convert("RGB")
        arr = np.array(rgb)
        bgr = cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)
        return bgr, exif_transposed, has_camera_exif


def _resize_to_working_bounds(bgr: np.ndarray) -> Tuple[np.ndarray, Optional[str]]:
    h, w = bgr.shape[:2]
    max_dim = max(h, w)
    if max_dim > MAX_WORKING_DIMENSION:
        scale = MAX_WORKING_DIMENSION / float(max_dim)
        resized = cv2.resize(
            bgr,
            (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
            interpolation=cv2.INTER_AREA,
        )
        return resized, "downscaled_high_res"
    if w < MIN_READABLE_WIDTH and max_dim < 1800:
        scale = min(2.0, MIN_READABLE_WIDTH / float(max(w, 1)))
        if scale > 1.15:
            resized = cv2.resize(
                bgr,
                (int(round(w * scale)), int(round(h * scale))),
                interpolation=cv2.INTER_CUBIC,
            )
            return resized, "upscaled_low_res"
    return bgr, None


def _order_quad_points(pts: np.ndarray) -> np.ndarray:
    rect = np.zeros((4, 2), dtype="float32")
    s = pts.sum(axis=1)
    rect[0] = pts[np.argmin(s)]  # top-left
    rect[2] = pts[np.argmax(s)]  # bottom-right
    diff = np.diff(pts, axis=1)
    rect[1] = pts[np.argmin(diff)]  # top-right
    rect[3] = pts[np.argmax(diff)]  # bottom-left
    return rect


def _detect_and_warp_perspective(bgr: np.ndarray) -> Tuple[np.ndarray, bool]:
    """
    Attempt perspective correction ONLY when a high-confidence 4-corner document
    boundary covering a substantial fraction of the frame is detected against a
    distinct background. Otherwise return the original image untouched so no text
    near page margins is ever clipped.
    """
    h, w = bgr.shape[:2]
    img_area = float(h * w)
    if img_area <= 0:
        return bgr, False

    scale = 900.0 / float(max(h, w)) if max(h, w) > 900 else 1.0
    small = cv2.resize(bgr, (max(1, int(w * scale)), max(1, int(h * scale))))
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edged = cv2.Canny(blurred, 45, 140)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
    closed = cv2.morphologyEx(edged, cv2.MORPH_CLOSE, kernel)

    contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return bgr, False

    contours = sorted(contours, key=cv2.contourArea, reverse=True)[:5]
    small_area = float(small.shape[0] * small.shape[1])

    for cnt in contours:
        area = cv2.contourArea(cnt)
        area_ratio = area / small_area
        if area_ratio < 0.32 or area_ratio > 0.94:
            continue
        peri = cv2.arcLength(cnt, True)
        approx = cv2.approxPolyDP(cnt, 0.02 * peri, True)
        if len(approx) != 4 or not cv2.isContourConvex(approx):
            continue

        pts = (approx.reshape(4, 2).astype("float32")) / scale
        rect = _order_quad_points(pts)
        (tl, tr, br, bl) = rect

        # Require genuinely tilted/skewed trapezoid or non-full-frame paper border
        top_w = np.linalg.norm(tr - tl)
        bot_w = np.linalg.norm(br - bl)
        left_h = np.linalg.norm(bl - tl)
        right_h = np.linalg.norm(br - tr)
        max_w = int(round(max(top_w, bot_w)))
        max_h = int(round(max(left_h, right_h)))
        if max_w < 200 or max_h < 200:
            continue

        # Check that opposite edges aren't absurdly skewed (avoid false triangles/shapes)
        if min(top_w, bot_w) < 0.55 * max(top_w, bot_w):
            continue
        if min(left_h, right_h) < 0.55 * max(left_h, right_h):
            continue

        dst = np.array(
            [[0, 0], [max_w - 1, 0], [max_w - 1, max_h - 1], [0, max_h - 1]],
            dtype="float32",
        )
        M = cv2.getPerspectiveTransform(rect, dst)
        warped = cv2.warpPerspective(
            bgr, M, (max_w, max_h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE
        )
        return warped, True

    return bgr, False


def _detect_illumination_and_photo_appearance(bgr: np.ndarray, has_camera_exif: bool, perspective_corrected: bool) -> bool:
    if has_camera_exif or perspective_corrected:
        return True
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    # Check uneven background brightness across 4 quadrants or dark/colored border
    small = cv2.resize(gray, (max(1, w // 4), max(1, h // 4)))
    bg = cv2.medianBlur(small, 31)
    bg_range = float(np.percentile(bg, 95) - np.percentile(bg, 10))
    # Clean digital screenshots/scans have almost uniform white background (bg_range < 25)
    # Photographed paper typically has shadows/gradient (bg_range >= 32)
    border_pixels = np.concatenate([small[0, :], small[-1, :], small[:, 0], small[:, -1]])
    dark_border_ratio = float(np.mean(border_pixels < 175))
    return bg_range >= 32.0 or dark_border_ratio >= 0.35


def _detect_orientation_with_ocr(bgr: np.ndarray, ocr_engine: Any) -> Tuple[np.ndarray, int]:
    """
    Detect 0 / 90 / 180 / 270 degree orientation using RapidOCR text detection boxes
    and RapidOCR's text_cls classifier on a downscaled preview, then rotate the full image.
    """
    if ocr_engine is None:
        return bgr, 0

    orig_h, orig_w = bgr.shape[:2]
    max_dim = max(orig_h, orig_w)
    if max_dim > ORIENTATION_DETECT_MAX_DIM:
        scale = ORIENTATION_DETECT_MAX_DIM / float(max_dim)
        probe = cv2.resize(
            bgr,
            (max(1, int(round(orig_w * scale))), max(1, int(round(orig_h * scale)))),
            interpolation=cv2.INTER_AREA,
        )
    else:
        probe = bgr

    try:
        dt_boxes, _ = ocr_engine(probe, use_det=True, use_cls=False, use_rec=False)
    except Exception:
        return bgr, 0

    if not dt_boxes:
        return bgr, 0

    vertical_count = 0
    horizontal_count = 0
    for box in dt_boxes:
        xs = [pt[0] for pt in box]
        ys = [pt[1] for pt in box]
        bw = max(xs) - min(xs)
        bh = max(ys) - min(ys)
        if bh > bw * 1.25:
            vertical_count += 1
        elif bw >= bh:
            horizontal_count += 1

    total_rot = 0
    working_probe = probe
    if vertical_count > horizontal_count and vertical_count >= 2:
        working_probe = cv2.rotate(working_probe, cv2.ROTATE_90_CLOCKWISE)
        total_rot = 90
        try:
            dt_boxes, _ = ocr_engine(working_probe, use_det=True, use_cls=False, use_rec=False)
        except Exception:
            return cv2.rotate(bgr, cv2.ROTATE_90_CLOCKWISE), total_rot
        if not dt_boxes:
            return cv2.rotate(bgr, cv2.ROTATE_90_CLOCKWISE), total_rot

    # Crop up to 14 horizontal boxes and run RapidOCR's 0-vs-180 classifier
    crops = []
    h, w = working_probe.shape[:2]
    sorted_boxes = sorted(
        dt_boxes,
        key=lambda b: (max(pt[0] for pt in b) - min(pt[0] for pt in b)),
        reverse=True,
    )[:14]
    for box in sorted_boxes:
        xs = [int(round(pt[0])) for pt in box]
        ys = [int(round(pt[1])) for pt in box]
        x1 = max(0, min(xs) - 2)
        y1 = max(0, min(ys) - 2)
        x2 = min(w, max(xs) + 2)
        y2 = min(h, max(ys) + 2)
        if x2 - x1 >= 20 and y2 - y1 >= 8:
            crops.append(working_probe[y1:y2, x1:x2])

    if crops and hasattr(ocr_engine, "text_cls"):
        try:
            _, cls_res, _ = ocr_engine.text_cls(crops)
            score_0 = 0.0
            score_180 = 0.0
            cnt_180 = 0
            for label, conf in cls_res:
                c_val = float(conf)
                if str(label) == "180":
                    score_180 += c_val
                    cnt_180 += 1
                else:
                    score_0 += c_val
            if cnt_180 > len(cls_res) / 2.0 and score_180 > score_0 * 1.1:
                total_rot = (total_rot + 180) % 360
        except Exception:
            pass

    if total_rot == 90:
        return cv2.rotate(bgr, cv2.ROTATE_90_CLOCKWISE), 90
    if total_rot == 180:
        return cv2.rotate(bgr, cv2.ROTATE_180), 180
    if total_rot == 270:
        return cv2.rotate(bgr, cv2.ROTATE_90_COUNTERCLOCKWISE), 270
    return bgr, 0


def _estimate_skew_angle(gray: np.ndarray) -> float:
    """Estimate fine skew angle in degrees (-18 to +18) using dilated text block contours."""
    # Adaptive threshold inverted so text strokes are white
    inv = cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 25, 15
    )
    # Connect characters horizontally into text lines
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (25, 3))
    dilated = cv2.dilate(inv, kernel, iterations=1)

    contours, _ = cv2.findContours(dilated, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    angles: List[float] = []
    weights: List[float] = []
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < 250:
            continue
        rect = cv2.minAreaRect(cnt)
        (rw, rh) = rect[1]
        angle = rect[2]
        if rw < 10 or rh < 10:
            continue
        if rw < rh:
            angle = angle + 90.0
        # Normalize to [-45, 45]
        while angle > 45.0:
            angle -= 90.0
        while angle < -45.0:
            angle += 90.0
        if abs(angle) <= 18.0 and max(rw, rh) / max(min(rw, rh), 1.0) >= 2.2:
            angles.append(angle)
            weights.append(area)

    if len(angles) < 3:
        return 0.0

    # Weighted median to resist outliers
    pairs = sorted(zip(angles, weights), key=lambda p: p[0])
    total_w = sum(w for _, w in pairs)
    acc = 0.0
    for ang, w in pairs:
        acc += w
        if acc >= total_w * 0.5:
            return round(float(ang), 2)
    return 0.0


def _deskew_bgr(bgr: np.ndarray, angle: float) -> np.ndarray:
    h, w = bgr.shape[:2]
    center = (w / 2.0, h / 2.0)
    M = cv2.getRotationMatrix2D(center, angle, 1.0)
    cos = abs(M[0, 0])
    sin = abs(M[0, 1])
    new_w = int(round((h * sin) + (w * cos)))
    new_h = int(round((h * cos) + (w * sin)))
    M[0, 2] += (new_w / 2.0) - center[0]
    M[1, 2] += (new_h / 2.0) - center[1]
    return cv2.warpAffine(
        bgr,
        M,
        (new_w, new_h),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_REPLICATE,
    )


def _enhance_contrast_sharpness_and_denoise(
    bgr: np.ndarray, photographed_appearance: bool
) -> Tuple[np.ndarray, List[str]]:
    steps: List[str] = []

    if photographed_appearance:
        # Illumination normalization on L channel in LAB color space to handle shadows/uneven phone lighting
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        l_chan, a_chan, b_chan = cv2.split(lab)
        bg = cv2.GaussianBlur(l_chan, (0, 0), sigmaX=35, sigmaY=35)
        # Normalize luminance while preserving dark ink strokes
        l_float = l_chan.astype(np.float32)
        bg_float = np.maximum(bg.astype(np.float32), 1.0)
        norm_l = np.clip((l_float / bg_float) * 230.0, 0, 255).astype(np.uint8)
        clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
        l_enh = clahe.apply(norm_l)
        merged = cv2.merge([l_enh, a_chan, b_chan])
        enhanced = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)
        # Edge-preserving denoising
        enhanced = cv2.bilateralFilter(enhanced, d=5, sigmaColor=40, sigmaSpace=40)
        steps.extend(["illumination_normalization", "clahe_contrast", "bilateral_denoise"])
    else:
        # Mild CLAHE + light denoise for scans without hurting crisp digital fonts
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        l_chan, a_chan, b_chan = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=1.5, tileGridSize=(8, 8))
        l_enh = clahe.apply(l_chan)
        enhanced = cv2.cvtColor(cv2.merge([l_enh, a_chan, b_chan]), cv2.COLOR_LAB2BGR)
        steps.append("clahe_contrast")

    # Gentle unsharp mask for crisp character edges
    gaussian = cv2.GaussianBlur(enhanced, (0, 0), sigmaX=1.2)
    sharpened = cv2.addWeighted(enhanced, 1.35, gaussian, -0.35, 0)
    steps.append("unsharp_sharpen")
    return sharpened, steps


def preprocess_image_for_ocr(
    img_bytes: bytes,
    ocr_engine: Any = None,
) -> ImagePreprocessingResult:
    """
    Apply EXIF orientation correction, perspective correction (when confident),
    0/90/180/270 orientation correction, fine deskewing, illumination normalization,
    noise reduction, contrast enhancement, and sharpening.
    """
    bgr, exif_transposed, has_camera_exif = _load_exif_upright_bgr(img_bytes)
    applied: List[str] = []
    warnings: List[str] = []

    if exif_transposed:
        applied.append("exif_orientation")

    bgr, resize_step = _resize_to_working_bounds(bgr)
    if resize_step:
        applied.append(resize_step)

    # Save EXIF-upright version before geometric warps/enhancement for quality comparison
    exif_upright_png = _encode_png(bgr)

    # Perspective correction when a clear 4-corner document sheet is visible
    warped, perspective_corrected = _detect_and_warp_perspective(bgr)
    if perspective_corrected:
        applied.append("perspective_correction")

    photographed_appearance = _detect_illumination_and_photo_appearance(
        warped, has_camera_exif=has_camera_exif, perspective_corrected=perspective_corrected
    )

    # Automatic 0 / 90 / 180 / 270 orientation correction
    oriented, rot_deg = _detect_orientation_with_ocr(warped, ocr_engine)
    if rot_deg != 0:
        applied.append(f"auto_rotate_{rot_deg}")

    # Fine deskewing
    gray_for_skew = cv2.cvtColor(oriented, cv2.COLOR_BGR2GRAY)
    skew_angle = _estimate_skew_angle(gray_for_skew)
    if abs(skew_angle) >= 0.7:
        oriented = _deskew_bgr(oriented, skew_angle)
        applied.append(f"deskew_{skew_angle:+.1f}deg")
    else:
        skew_angle = 0.0

    # Blur check on grayscale before/after
    blur_score = float(cv2.Laplacian(cv2.cvtColor(oriented, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var())
    if blur_score < BLUR_VARIANCE_LOW_THRESHOLD:
        warnings.append(
            "Image appears slightly blurry or low-resolution; carefully verify extracted text."
        )

    # Contrast, illumination, noise reduction & sharpening
    enhanced, enhance_steps = _enhance_contrast_sharpness_and_denoise(
        oriented, photographed_appearance=photographed_appearance
    )
    applied.extend(enhance_steps)

    processed_png = _encode_png(enhanced)

    return ImagePreprocessingResult(
        processed_png_bytes=processed_png,
        exif_upright_png_bytes=exif_upright_png,
        rotation_degrees=rot_deg,
        exif_transposed=exif_transposed,
        deskew_angle=skew_angle,
        perspective_corrected=perspective_corrected,
        photographed_appearance=photographed_appearance,
        blur_score=round(blur_score, 2),
        preprocessing_applied=applied,
        warnings=warnings,
    )
