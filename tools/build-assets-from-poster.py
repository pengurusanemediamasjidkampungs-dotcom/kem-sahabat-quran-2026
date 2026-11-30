"""
Jana semula dua aset web daripada poster potret rasmi KSQ 2026.

Input  : web/assets/Poster-KSQ26-Potrait.jpg   (1687 x 2109, JPEG baseline)
Output : web/assets/KSQ-2026-poster.pdf        (1 halaman potret, sedia cetak)
         web/assets/og-ksq.jpg                 (1200 x 630, pratonton WhatsApp)

Jalankan dari akar projek:
    python tools/build-assets-from-poster.py

Nota teknikal:
- PDF menyemat JPEG asal terus (penapis DCTDecode), tanpa kod semula. Piksel
  poster kekal sama dan saiz fail hampir menyamai JPEG sumber.
- Imej OG ialah potongan 16:9 di bahagian atas poster (logo, tajuk, slogan).
  Potongan berhenti sebelum kad maklumat bermula supaya tiada elemen terkerat.
"""

import struct
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "web" / "assets"
SRC = ASSETS / "Poster-KSQ26-Potrait.jpg"
PDF_OUT = ASSETS / "KSQ-2026-poster.pdf"
OG_OUT = ASSETS / "og-ksq.jpg"

# Imej OG: saiz standard rangkaian sosial.
OG_W, OG_H = 1200, 630
# Baris terakhir potongan OG. Kad maklumat poster bermula sekitar baris 879;
# 860 memberi ruang untuk ekor huruf slogan tanpa menyentuh kad.
OG_CROP_BOTTOM = 860
OG_QUALITY = 88

# 210 DPI menjadikan halaman 204 x 255 mm: muat A4 potret dengan margin.
PDF_DPI = 210
PDF_TITLE = "Kem Sahabat Quran 2026 - Poster Rasmi"


def strip_app_markers(jpeg: bytes) -> bytes:
    """Buang penanda APPn/COM (cth. EXIF) supaya aliran DCTDecode bersih.

    Data imbasan tidak disentuh, jadi imej kekal bit-identik.
    """
    out = bytearray(jpeg[:2])  # SOI
    i = 2
    while i < len(jpeg):
        if jpeg[i] != 0xFF:
            out.extend(jpeg[i:])
            break
        marker = jpeg[i + 1]
        if marker == 0xDA:  # SOS: baki fail ialah data imbasan
            out.extend(jpeg[i:])
            break
        if marker == 0xD9:  # EOI
            out.extend(jpeg[i : i + 2])
            break
        seg_len = struct.unpack(">H", jpeg[i + 2 : i + 4])[0]
        if not (0xE0 <= marker <= 0xEF or marker == 0xFE):
            out.extend(jpeg[i : i + 2 + seg_len])
        i += 2 + seg_len
    return bytes(out)


def build_pdf(jpeg: bytes, px_w: int, px_h: int, dpi: int, out: Path, title: str) -> None:
    """Tulis PDF 1.4 satu halaman dengan JPEG disemat sebagai DCTDecode."""
    pt_w = px_w * 72.0 / dpi
    pt_h = px_h * 72.0 / dpi
    content = f"q\n{pt_w:.2f} 0 0 {pt_h:.2f} 0 0 cm\n/Im0 Do\nQ\n".encode("ascii")

    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pt_w:.2f} {pt_h:.2f}] "
            f"/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>"
        ).encode("ascii"),
        (
            f"<< /Type /XObject /Subtype /Image /Width {px_w} /Height {px_h} "
            f"/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode "
            f"/Length {len(jpeg)} >>"
        ).encode("ascii"),
        None,  # stream kandungan, diisi di bawah
        f"<< /Title ({title}) /Creator (KSQ 2026) /Producer (Pillow) >>".encode("ascii"),
    ]

    buf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]

    def write_object(num: int, body: bytes) -> None:
        offsets.append(len(buf))
        buf.extend(f"{num} 0 obj\n".encode("ascii"))
        buf.extend(body)
        buf.extend(b"\nendobj\n")

    for index, body in enumerate(objects, start=1):
        if index == 5:
            offsets.append(len(buf))
            buf.extend(b"5 0 obj\n")
            buf.extend(f"<< /Length {len(content)} >>\nstream\n".encode("ascii"))
            buf.extend(content)
            buf.extend(b"endstream\nendobj\n")
            continue
        if index == 4:
            offsets.append(len(buf))
            buf.extend(b"4 0 obj\n")
            buf.extend(body)
            buf.extend(b"\nstream\n")
            buf.extend(jpeg)
            buf.extend(b"\nendstream\nendobj\n")
            continue
        write_object(index, body)

    xref_at = len(buf)
    count = len(objects) + 1
    buf.extend(f"xref\n0 {count}\n".encode("ascii"))
    buf.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        buf.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    buf.extend(
        f"trailer\n<< /Size {count} /Root 1 0 R /Info 6 0 R >>\n"
        f"startxref\n{xref_at}\n%%EOF\n".encode("ascii")
    )

    out.write_bytes(bytes(buf))


def main() -> None:
    if not SRC.exists():
        raise SystemExit(f"Sumber tidak dijumpai: {SRC}")

    poster = Image.open(SRC)
    if poster.mode != "RGB":
        poster = poster.convert("RGB")
    px_w, px_h = poster.size
    print(f"sumber : {SRC.name}  {px_w}x{px_h}")

    # --- PDF -------------------------------------------------------------
    jpeg = strip_app_markers(SRC.read_bytes())
    build_pdf(jpeg, px_w, px_h, PDF_DPI, PDF_OUT, PDF_TITLE)
    print(
        f"PDF    : {PDF_OUT.name}  {PDF_OUT.stat().st_size / 1024:.0f} KB  "
        f"halaman {px_w * 72 / PDF_DPI / 72 * 25.4:.0f} x {px_h * 72 / PDF_DPI / 72 * 25.4:.0f} mm"
    )

    # --- OG image --------------------------------------------------------
    crop_w = round(OG_CROP_BOTTOM * OG_W / OG_H)
    if crop_w > px_w:
        raise SystemExit("Potongan OG lebih lebar daripada poster; laraskan OG_CROP_BOTTOM.")
    x0 = (px_w - crop_w) // 2
    og = poster.crop((x0, 0, x0 + crop_w, OG_CROP_BOTTOM))
    og = og.resize((OG_W, OG_H), Image.LANCZOS)
    og.save(OG_OUT, "JPEG", quality=OG_QUALITY, subsampling=0, optimize=True, progressive=False)
    print(
        f"OG     : {OG_OUT.name}  {OG_OUT.stat().st_size / 1024:.0f} KB  "
        f"{OG_W}x{OG_H}  (potongan {crop_w}x{OG_CROP_BOTTOM}, buang {x0}px kiri/kanan)"
    )


if __name__ == "__main__":
    main()
