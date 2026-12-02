"""Serving the website, and the certificates that let iPhone Safari use it over https."""

import datetime as dt
import os
import time

from cryptography import x509
from cryptography.x509.oid import ExtendedKeyUsageOID
from fastapi.testclient import TestClient

from viettime_server.__main__ import website_problem
from viettime_server.api import create_app
from viettime_server.certs import SERVER_DAYS, ensure_certs
from viettime_server.fakes import FakeBrain, FakeEars, FakeVoice
from viettime_server.store import Store
from viettime_server.tutor import Tutor


def load(path):
    return x509.load_pem_x509_certificate(path.read_bytes())


def names(cert):
    san = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    return {str(ip) for ip in san.get_values_for_type(x509.IPAddress)} | set(san.get_values_for_type(x509.DNSName))


def test_certificates_follow_ios_rules(tmp_path):
    certs = ensure_certs(tmp_path, ["192.168.40.50", "localhost", "127.0.0.1", "desktop-1.local"])
    assert certs.created_ca and certs.renewed
    ca, server = load(certs.ca), load(certs.cert)

    server.verify_directly_issued_by(ca)  # the iPhone trusts the authority, so it trusts this
    assert ca.extensions.get_extension_for_class(x509.BasicConstraints).value.ca
    assert not server.extensions.get_extension_for_class(x509.BasicConstraints).value.ca
    assert names(server) == {"192.168.40.50", "localhost", "127.0.0.1", "desktop-1.local"}
    assert ExtendedKeyUsageOID.SERVER_AUTH in server.extensions.get_extension_for_class(x509.ExtendedKeyUsage).value
    assert server.not_valid_after_utc - server.not_valid_before_utc <= dt.timedelta(days=SERVER_DAYS)  # iOS limit
    assert certs.ca_name.startswith("VietTime on ")


def test_same_address_reuses_everything(tmp_path):
    first = ensure_certs(tmp_path, ["192.168.40.50", "localhost"])
    before = first.cert.read_bytes()
    again = ensure_certs(tmp_path, ["192.168.40.50", "localhost"])
    assert not again.created_ca and not again.renewed
    assert again.cert.read_bytes() == before


def test_new_wifi_address_keeps_the_authority(tmp_path):
    first = ensure_certs(tmp_path, ["192.168.40.50", "localhost"])
    ca_before = first.ca.read_bytes()
    moved = ensure_certs(tmp_path, ["192.168.40.77", "localhost"], must_cover=["192.168.40.77"])
    assert moved.renewed and not moved.created_ca
    assert moved.ca.read_bytes() == ca_before  # nothing to reinstall on the iPhone
    assert "192.168.40.77" in names(load(moved.cert))
    load(moved.cert).verify_directly_issued_by(load(moved.ca))


def test_extra_names_alone_dont_force_a_new_certificate(tmp_path):
    ensure_certs(tmp_path, ["192.168.40.50", "localhost"])
    again = ensure_certs(tmp_path, ["192.168.40.50", "localhost", "10.0.0.9"], must_cover=["192.168.40.50", "localhost"])
    assert not again.renewed


def make_client(tmp_path, web_dir=None, ca=None):
    tutor = Tutor(FakeEars(), FakeBrain(delay=0), FakeVoice(), Store(tmp_path / "t.db"), tmp_path / "audio", log=lambda *_: None)
    return TestClient(create_app(tutor, {"mode": "fake"}, web_dir, ca))


def test_website_is_served_and_api_still_wins(tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>VietTime</title>")
    (dist / "assets" / "index-abc123.js").write_text("console.log(1)")
    client = make_client(tmp_path, dist)

    page = client.get("/")
    assert page.status_code == 200 and "VietTime" in page.text
    assert page.headers["cache-control"] == "no-cache"  # a rebuild shows on the next reload
    asset = client.get("/assets/index-abc123.js")
    assert asset.status_code == 200 and "immutable" in asset.headers["cache-control"]
    assert client.get("/api/health").json()["mode"] == "fake"


def test_website_not_built_yet_explains_and_picks_up_a_later_build(tmp_path):
    dist = tmp_path / "dist"
    client = make_client(tmp_path, dist)
    first = client.get("/")
    assert first.status_code == 503 and "npm run build" in first.text

    dist.mkdir()
    (dist / "index.html").write_text("<!doctype html><title>Built</title>")
    assert "Built" in client.get("/").text  # no server restart needed


def test_certificate_download_for_the_iphone(tmp_path):
    certs = ensure_certs(tmp_path / "certs", ["192.168.40.50", "localhost"])
    client = make_client(tmp_path, ca=certs.ca)
    r = client.get("/setup/viettime-ca.crt")
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/x-x509-ca-cert"  # makes Safari offer to install it
    assert r.content == certs.ca.read_bytes()
    assert b"PRIVATE" not in r.content
    assert make_client(tmp_path).get("/setup/viettime-ca.crt").status_code == 404


def test_website_problem_spots_missing_and_stale_builds(tmp_path):
    web = tmp_path / "web"
    (web / "src").mkdir(parents=True)
    (web / "src" / "main.tsx").write_text("x")
    dist = web / "dist"
    assert website_problem(dist) == "missing"

    dist.mkdir()
    (dist / "index.html").write_text("built")
    old = time.time() - 60
    os.utime(dist / "index.html", (old, old))
    assert website_problem(dist) == "stale"  # code changed after the build

    (dist / "index.html").write_text("rebuilt")
    assert website_problem(dist) is None
