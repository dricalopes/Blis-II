"""Gera PDFs mínimos e o manifesto de evidências, sem dependências externas."""
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "site"
FIXTURES = [
    dict(key="matricula", name="Matrícula nº 12.345", file="matricula.pdf", message=7, page=1, number="12.345"),
    dict(key="v2", name="Minuta V2", file="minuta-v2.pdf", message=9, page=2, number="12.345", share="50%/50%"),
    dict(key="v3", name="V3 · final.pdf", file="final.pdf", message=11, page=2, number="12.354", share="60%/40%"),
    dict(key="v4", name="Minuta V4", file="minuta-v4.pdf", message=13, page=2, number="12.345", share="50%/50%"),
]


def pdf(pages):
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"", b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"]
    kids = []
    for lines in pages:
        page = len(objects) + 1
        kids.append(f"{page} 0 R")
        objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents {page + 1} 0 R >>".encode())
        stream = b"BT /F1 16 Tf 22 TL 65 770 Td "
        for line in lines:
            escaped = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
            stream += f"({escaped}) Tj T* ".encode("cp1252")
        stream += b"ET"
        objects.append(b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream")
    objects[1] = f"<< /Type /Pages /Count {len(kids)} /Kids [{' '.join(kids)}] >>".encode()
    output = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for index, obj in enumerate(objects, 1):
        offsets.append(len(output))
        output += b"%d 0 obj\n" % index + obj + b"\nendobj\n"
    start = len(output)
    output += b"xref\n0 %d\n0000000000 65535 f \n" % (len(offsets) + 1)
    for offset in offsets:
        output += b"%010d 00000 n \n" % offset
    output += b"trailer\n<< /Root 1 0 R /Size %d >>\nstartxref\n%d\n%%%%EOF\n" % (len(offsets) + 1, start)
    return output


def main():
    for doc in FIXTURES:
        title = doc["name"]
        header = [title, "DEMO-001 | Documento fictício, sem validade", ""]
        if doc["key"] == "matricula":
            pages = [header + [f'Matrícula do imóvel: {doc["number"]}', "Registro fictício para conferência.", "", "Página 1 de 1"]]
        else:
            pages = [header + ["Minuta de escritura de divórcio consensual.", "", "Página 1 de 2"],
                     header + ["Cláusula 4 — Partilha do imóvel", f'Partilha (Parte A / Parte B): {doc["share"]}',
                               f'Matrícula do imóvel: {doc["number"]}', "", "Página 2 de 2"]]
        data = pdf(pages)
        (ROOT / "docs" / doc["file"]).write_bytes(data)
        doc["hash"] = sha256(data).hexdigest()
    (ROOT / "docs" / "manifest.json").write_text(json.dumps(FIXTURES, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
