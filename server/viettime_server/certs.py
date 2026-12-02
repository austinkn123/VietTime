"""The certificates that let iPhone Safari talk to this PC over https.

Why: Safari only lets a website use the microphone over a secure (https)
connection. https needs a certificate, a small file that proves "this really is
the PC at 192.168.x.x". Public websites buy theirs from a company everyone
trusts (a "certificate authority"), but no company will vouch for an address
inside your home. So this PC becomes its own tiny certificate authority:

1. The first time the server starts, it makes a "VietTime" authority (ca.pem
   plus its secret key, ca-key.pem). You install ca.pem on the iPhone once and
   tell iOS to trust it.
2. With that authority, the server signs a certificate for this PC's addresses
   (server.pem plus server-key.pem). Safari sees it was signed by an authority
   the iPhone trusts, so the padlock shows and the mic is allowed.
3. If the PC's Wi-Fi address changes, only step 2 is redone. The iPhone keeps
   trusting the same authority, so you never reinstall anything.

ca-key.pem can sign a certificate for any website, and the iPhone would believe
it. It never leaves the PC: keep the server/data folder private.
"""

import datetime as dt
import ipaddress
import socket
from dataclasses import dataclass
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

CA_YEARS = 10
# iOS refuses https certificates that last longer than 825 days.
SERVER_DAYS = 825
RENEW_WITHIN_DAYS = 30


@dataclass
class Certs:
    ca: Path  # what the iPhone installs
    cert: Path  # what the server shows Safari
    key: Path
    renewed: bool  # the server certificate was just (re)made
    created_ca: bool  # the authority was just made, so the iPhone needs to install it

    @property
    def ca_name(self) -> str:
        """How the authority is listed in iPhone Settings."""
        cert = x509.load_pem_x509_certificate(self.ca.read_bytes())
        return cert.subject.get_attributes_for_oid(NameOID.COMMON_NAME)[0].value


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _write_key(key, path: Path) -> None:
    path.write_bytes(
        key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.TraditionalOpenSSL, serialization.NoEncryption())
    )


def _load_key(path: Path):
    return serialization.load_pem_private_key(path.read_bytes(), password=None)


def _make_ca(cert_path: Path, key_path: Path) -> None:
    key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    host = socket.gethostname() or "this PC"
    name = x509.Name(
        [
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "VietTime"),
            x509.NameAttribute(NameOID.COMMON_NAME, f"VietTime on {host}"),
        ]
    )
    now = _now()
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - dt.timedelta(days=1))
        .not_valid_after(now + dt.timedelta(days=365 * CA_YEARS))
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                key_cert_sign=True,
                crl_sign=True,
                content_commitment=False,
                key_encipherment=False,
                data_encipherment=False,
                key_agreement=False,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
        .sign(key, hashes.SHA256())
    )
    _write_key(key, key_path)
    cert_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))


def _san_entries(hosts: list[str]) -> list[x509.GeneralName]:
    entries: list[x509.GeneralName] = []
    for h in dict.fromkeys(hosts):  # keep order, drop repeats
        try:
            entries.append(x509.IPAddress(ipaddress.ip_address(h)))
        except ValueError:
            entries.append(x509.DNSName(h))
    return entries


def _make_server_cert(hosts: list[str], ca_cert_path: Path, ca_key_path: Path, cert_path: Path, key_path: Path) -> None:
    ca_cert = x509.load_pem_x509_certificate(ca_cert_path.read_bytes())
    ca_key = _load_key(ca_key_path)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    now = _now()
    cert = (
        x509.CertificateBuilder()
        .subject_name(x509.Name([x509.NameAttribute(NameOID.ORGANIZATION_NAME, "VietTime"), x509.NameAttribute(NameOID.COMMON_NAME, hosts[0])]))
        .issuer_name(ca_cert.subject)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - dt.timedelta(days=1))
        .not_valid_after(now + dt.timedelta(days=SERVER_DAYS - 1))
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                key_encipherment=True,
                key_cert_sign=False,
                crl_sign=False,
                content_commitment=False,
                data_encipherment=False,
                key_agreement=False,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
        .add_extension(x509.SubjectAlternativeName(_san_entries(hosts)), critical=False)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
        .sign(ca_key, hashes.SHA256())
    )
    _write_key(key, key_path)
    cert_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))


def _server_cert_ok(cert_path: Path, ca_cert_path: Path, must_cover: list[str]) -> bool:
    """True if the existing server certificate still works: signed by our authority, not expiring, covers the addresses."""
    try:
        cert = x509.load_pem_x509_certificate(cert_path.read_bytes())
        ca = x509.load_pem_x509_certificate(ca_cert_path.read_bytes())
        cert.verify_directly_issued_by(ca)
        if cert.not_valid_after_utc - _now() < dt.timedelta(days=RENEW_WITHIN_DAYS):
            return False
        names = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
        covered = {str(ip) for ip in names.get_values_for_type(x509.IPAddress)} | set(names.get_values_for_type(x509.DNSName))
    except Exception:
        return False
    return all(h in covered for h in must_cover)


def ensure_certs(cert_dir: Path, hosts: list[str], must_cover: list[str] | None = None) -> Certs:
    """Make the authority if there's none yet, and a server certificate for `hosts` if the current one doesn't fit.

    `must_cover` are the addresses that force a new server certificate when missing
    (the PC's Wi-Fi address); the rest of `hosts` are added whenever one is made.
    """
    cert_dir.mkdir(parents=True, exist_ok=True)
    ca, ca_key = cert_dir / "ca.pem", cert_dir / "ca-key.pem"
    cert, key = cert_dir / "server.pem", cert_dir / "server-key.pem"

    created_ca = False
    if not (ca.exists() and ca_key.exists()):
        _make_ca(ca, ca_key)
        created_ca = True

    renewed = False
    if created_ca or not key.exists() or not _server_cert_ok(cert, ca, must_cover if must_cover is not None else hosts):
        _make_server_cert(hosts, ca, ca_key, cert, key)
        renewed = True
    return Certs(ca=ca, cert=cert, key=key, renewed=renewed, created_ca=created_ca)


def this_pc_names(lan_ip: str) -> list[str]:
    """Every name and address the iPhone (or this PC) might use for the server."""
    hosts = [lan_ip]
    name = socket.gethostname()
    try:
        hosts += [ip for ip in socket.gethostbyname_ex(name)[2] if not ip.startswith("127.")]
    except OSError:
        pass
    hosts += ["localhost", "127.0.0.1"]
    if name:
        hosts += [name.lower(), f"{name.lower()}.local"]
    return list(dict.fromkeys(hosts))
