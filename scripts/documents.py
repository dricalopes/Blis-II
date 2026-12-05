"""Gera PDFs mínimos e o manifesto de evidências, sem dependências externas."""
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "site"
IDENTITY = {"Nome 1": "Lia Exemplo", "Nome 2": "Rui Exemplo", "CPF 1": "529.982.247-25", "CPF 2": "111.444.777-35"}
MARRIAGE = {"Data do casamento": "22/02/2018", "Regime": "Comunhão parcial de bens"}
PROPERTY = {"Matrícula": "12.345"}
FINAL = {**IDENTITY, **MARRIAGE, **PROPERTY, "Partilha": "50%/50%", "Valor 1": "100.000,00",
         "Valor 2": "100.000,00", "Data da escritura": "07/12/2026", "Cartório": "Cartório Exemplo"}
FIXTURES = {
    "identidades-demo": ("Referência", IDENTITY),
    "certidao-demo": ("Referência", MARRIAGE),
    "matricula-demo": ("Referência", PROPERTY),
    "minuta-rascunho": ("Referência", {**FINAL, "Matrícula": "12.354", "Partilha": "60%/40%"}),
    "minuta-revisada": ("Referência", FINAL),
    "escritura-recebida": ("Escritura", {**FINAL, "Matrícula": "12.354"}),
    "escritura-corrigida": ("Escritura", FINAL),
}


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
    docs = ROOT / "docs"
    manifest = []
    for name, (kind, fields) in FIXTURES.items():
        filename = name + ".pdf"
        data = pdf([[name, "DEMO-001 | Documento fictício, sem validade", "",
                     *[f"{key}: {value}" for key, value in fields.items()]]])
        (docs / filename).write_bytes(data)
        transcript = filename + ".txt"
        (docs / transcript).write_text(kind + ": " + "; ".join(f"{k}={v}" for k, v in fields.items()) + "\n", encoding="utf-8")
        manifest.extend([dict(name=filename, sha256=sha256(data).hexdigest()), dict(name=transcript)])
    for number, fee, value, due in [("01","Emolumentos","1.000,00","08/12/2026"),("02","ISS fictício","200,00","09/12/2026")]:
        for kind, detail in [("guia", f"Vencimento: {due}"), ("recibo", "Pagamento informado: 03/12/2026")]:
            filename = f"{kind}-mc{number}.pdf"
            data = pdf([[f"{kind.capitalize()} MC-{number}", "DEMO-001 | Documento fictício, sem validade", "", fee, "R$ " + value, detail]])
            (docs / filename).write_bytes(data)
            manifest.append(dict(name=filename, sha256=sha256(data).hexdigest()))
    (docs / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
