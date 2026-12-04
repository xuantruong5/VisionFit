"""Unicode (Vietnamese) text on OpenCV frames.

cv2.putText uses Hershey fonts that only contain ASCII, so "Lỗi chưa đủ sâu" is drawn as "L?i ch?a d? sâu".
put_text() has the same signature as cv2.putText; pure-ASCII strings still go through cv2.putText (identical look),
anything else is rendered with a Unicode TrueType font via PIL and alpha-blended into the frame.
If no Unicode font is found it falls back to diacritic-stripped ASCII so the HUD is never garbled.
"""
import unicodedata
from functools import lru_cache

import cv2
import numpy as np

_FONTS = [
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial Unicode.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
]


def ascii_vi(text):
    """Fallback: strip Vietnamese diacritics / symbols so Hershey fonts can draw it."""
    t = str(text).replace("°", " deg").replace("≥", ">=").replace("≤", "<=").replace("đ", "d").replace("Đ", "D")
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode("ascii")
    return " ".join(t.split())


@lru_cache(maxsize=1)
def _font_path():
    from pathlib import Path
    for p in _FONTS:
        if Path(p).is_file():
            return p
    return None


@lru_cache(maxsize=64)
def _font(px):
    from PIL import ImageFont
    return ImageFont.truetype(_font_path(), px)


def put_text(img, text, org, fontFace=cv2.FONT_HERSHEY_SIMPLEX, fontScale=0.6, color=(255, 255, 255), thickness=1,
             lineType=cv2.LINE_AA):
    """Drop-in replacement for cv2.putText that supports Vietnamese diacritics. org = baseline-left (like cv2)."""
    text = "" if text is None else str(text)
    if text.isascii():
        return cv2.putText(img, text, org, fontFace, fontScale, color, thickness, lineType)
    try:
        if _font_path() is None:
            raise RuntimeError("no unicode font")
        from PIL import Image, ImageDraw
        font = _font(max(10, int(round(fontScale * 34))))
        sw = 1 if (thickness >= 2 and fontScale >= 0.62) else 0
        l, t, r, b = font.getbbox(text, anchor="ls", stroke_width=sw)
        mask = Image.new("L", (r - l + 2, b - t + 2), 0)
        ImageDraw.Draw(mask).text((-l + 1, -t + 1), text, font=font, fill=255, anchor="ls", stroke_width=sw)
        a = np.asarray(mask, dtype=np.float32)[:, :, None] / 255.0
        x0, y0 = int(org[0]) + l - 1, int(org[1]) + t - 1
        H, W = img.shape[:2]
        xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + a.shape[1]), min(H, y0 + a.shape[0])
        if xb <= xa or yb <= ya:
            return img
        a = a[ya - y0:yb - y0, xa - x0:xb - x0]
        roi = img[ya:yb, xa:xb].astype(np.float32)
        col = np.array(color[:3], dtype=np.float32).reshape(1, 1, 3)
        img[ya:yb, xa:xb] = (roi * (1 - a) + col * a).astype(np.uint8)
        return img
    except Exception:
        return cv2.putText(img, ascii_vi(text), org, fontFace, fontScale, color, thickness, lineType)
