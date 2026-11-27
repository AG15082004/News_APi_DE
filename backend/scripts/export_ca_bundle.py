"""Build a PEM CA bundle = certifi's Mozilla roots + the Windows ROOT/CA stores.

Use when antivirus (e.g. Avast Web Shield) or a corporate proxy re-signs HTTPS traffic, which breaks
`az account get-access-token` and pip. Point AZURE_CLI_CA_BUNDLE at the output file.

    python scripts/export_ca_bundle.py            # writes backend/certs/ca-bundle.pem
    python scripts/export_ca_bundle.py out.pem
"""

from __future__ import annotations

import ssl
import sys
from pathlib import Path


def main() -> int:
    if sys.platform != "win32":
        print("This helper reads the Windows certificate store; on other platforms use the OS bundle.")
        return 1
    try:
        import certifi

        base = Path(certifi.where()).read_text(encoding="ascii")
    except ImportError:
        base = ""

    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "certs" / "ca-bundle.pem"
    out.parent.mkdir(parents=True, exist_ok=True)

    pems: list[str] = []
    for store in ("ROOT", "CA"):
        for der, encoding, trust in ssl.enum_certificates(store):
            if encoding == "x509_asn":
                pems.append(ssl.DER_cert_to_PEM_cert(der))
    out.write_text(base + "\n" + "".join(pems), encoding="ascii")
    print(f"Wrote {len(pems)} Windows certificates (+ certifi roots) to {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
