"""Build the KSQ 2026 poster: place the registration QR in the placeholder.

Usage (from the repo root):
    python tools/build-poster.py

Reads  : assets/Poster KSQ terbaru 28 November 2026.jpg   (2752 x 1536)
Writes : assets/KSQ-2026-poster.jpg / .pdf
         assets/poster-preview.jpg   (1200 wide)
         assets/og-ksq.jpg           (1200 x 630)
         and the same files under web/assets/.
"""

import io
from pathlib import Path

import cv2
import numpy as np
import segno
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
WEB_ASSETS = ROOT / "web" / "assets"

SRC = ASSETS / "Poster KSQ terbaru 28 November 2026.jpg"
URL = (
    "https://pengurusanemediamasjidkampungs-dotcom.github.io/"
    "kem-sahabat-quran-2026"
)

# Visible white area of the rounded QR placeholder on the 2752 x 1536 artwork.
# Measured with a near-white connected-component scan (left, top, width, height).
BOX = (1201, 1209, 273, 239)

# segno picks version 5 at ECC M for this URL: 37 modules + 4 quiet each side.
QUIET = 4
SCALE = 5  # whole pixels per module -> 45 * 5 = 225 px
SIDE_PX = (37 + QUIET * 2) * SCALE


def render_qr() -> Image.Image:
    qr = segno.make(URL, error="m", boost_error=False)
    cells, _ = qr.symbol_size(border=QUIET)
    if qr.version != 5 or cells * SCALE != SIDE_PX:
        raise SystemExit(f"Unexpected QR geometry: v{qr.version} {cells} cells")
    buf = io.BytesIO()
    qr.save(buf, kind="png", scale=SCALE, border=QUIET,
            dark="#000000", light="#ffffff")
    buf.seek(0)
    return Image.open(buf).convert("L")


def main() -> None:
    src = Image.open(SRC).convert("RGB")
    if src.size != (2752, 1536):
        raise SystemExit(f"Unexpected source size: {src.size}")

    qr = render_qr()
    if qr.size != (SIDE_PX, SIDE_PX):
        raise SystemExit(f"Unexpected QR raster: {qr.size}")

    poster = src.copy()
    x = BOX[0] + (BOX[2] - qr.width) // 2
    y = BOX[1] + (BOX[3] - qr.height) // 2
    poster.paste(Image.merge("RGB", (qr, qr, qr)), (x, y))
    print(f"QR pasted at ({x}, {y}), {qr.width}px")

    # Decode self-check on the composed artwork.
    detector = cv2.QRCodeDetector()
    arr = cv2.cvtColor(np.array(poster), cv2.COLOR_RGB2BGR)
    text, _, _ = detector.detectAndDecode(arr)
    print("decoded:", text)
    if text != URL:
        raise SystemExit("QR self-check failed")

    jpg = dict(quality=94, subsampling=0, optimize=True, progressive=True)
    poster.save(ASSETS / "KSQ-2026-poster.jpg", "JPEG", **jpg)
    poster.save(WEB_ASSETS / "KSQ-2026-poster.jpg", "JPEG", **jpg)

    preview_w = 1200
    preview_h = round(poster.height * preview_w / poster.width)
    preview = poster.resize((preview_w, preview_h), Image.LANCZOS)
    preview.save(ASSETS / "poster-preview.jpg", "JPEG", quality=86,
                 optimize=True, progressive=True)
    preview.save(WEB_ASSETS / "poster-preview.jpg", "JPEG", quality=86,
                 optimize=True, progressive=True)
    print("preview:", preview.size)

    dpi = poster.width / (420 / 25.4)
    poster.save(ASSETS / "KSQ-2026-poster.pdf", "PDF",
                resolution=round(dpi, 2), quality=95)
    poster.save(WEB_ASSETS / "KSQ-2026-poster.pdf", "PDF",
                resolution=round(dpi, 2), quality=95)
    print(f"pdf: 420 mm wide at {dpi:.1f} dpi")

    og_h = round(poster.height * preview_w / poster.width)
    og = poster.resize((preview_w, og_h), Image.LANCZOS)
    top = (og_h - 630) // 2
    og = og.crop((0, top, preview_w, top + 630))
    og.save(ASSETS / "og-ksq.jpg", "JPEG", quality=86,
            optimize=True, progressive=True)
    og.save(WEB_ASSETS / "og-ksq.jpg", "JPEG", quality=86,
            optimize=True, progressive=True)
    print("og:", og.size)


if __name__ == "__main__":
    main()
