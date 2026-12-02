"""Start the VietTime server on this PC. It also serves the website you open on the iPhone.

    python -m viettime_server          # the real models (ears, brain, voice)
    python -m viettime_server --fake   # no models: canned replies and beeps, to test the website
"""

import argparse
import shutil
import socket
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = ROOT.parent
DEFAULT_BRAIN = "qwen3:8b"
DEFAULT_EARS = "vinai/PhoWhisper-medium"


def lan_ip() -> str:
    """This PC's address on the home network (no traffic is sent)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
        except OSError:
            return "127.0.0.1"


def port_free(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if sys.platform != "win32":
            # Like the server itself: a just-closed connection lingering on the port doesn't count as in use.
            # (On Windows this option would let two servers share a port, so it's left off there.)
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((host, port))
            return True
        except OSError:
            return False


def website_problem(dist: Path) -> str | None:
    """Why the built website is missing or out of date, if it is."""
    index = dist / "index.html"
    if not index.exists():
        return "missing"
    source = dist.parent
    files = [source / "index.html", source / "package.json"]
    for folder in ("src", "public"):
        if (source / folder).is_dir():
            files += [p for p in (source / folder).rglob("*") if p.is_file()]
    newest = max((p.stat().st_mtime for p in files if p.exists()), default=0)
    return "stale" if newest > index.stat().st_mtime + 1 else None


def load_engines(args):
    if args.fake:
        from .fakes import FakeBrain, FakeEars, FakeVoice

        info = {"mode": "fake", "brain": "fake", "ears": "fake", "voice": "beeps"}
        return FakeEars(), FakeBrain(delay=args.fake_delay), FakeVoice(), info

    from .engines import Brain, Ears, Voice

    def step(label, fn):
        print(f"Loading {label}...", flush=True)
        start = time.perf_counter()
        result = fn()
        print(f"  ready in {time.perf_counter() - start:.0f} s", flush=True)
        return result

    voice = step(f"voice (VieNeu-TTS on {args.tts_device})", lambda: Voice(args.tts_device))
    ears = step(f"ears ({args.ears_model} on {args.ears_device})", lambda: Ears(args.ears_model, args.ears_device))
    brain = Brain(args.brain, host=args.ollama)
    try:
        step(f"brain ({args.brain} through Ollama)", brain.warm)
    except Exception as e:
        sys.exit(f"Couldn't reach the brain: {e}\nOpen the Ollama app, and run `ollama pull {args.brain}` if you haven't.")
    share = brain.gpu_share()
    if share is not None and share < 0.99:
        print(f"  warning: only {share:.0%} of the brain fits on the GPU, so replies will be slow")
    info = {"mode": "real", "brain": args.brain, "ears": args.ears_model, "voice": "VieNeu-TTS v3 Turbo"}
    return ears, brain, voice, info


def main(argv=None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")  # Vietnamese text in the Windows console

    parser = argparse.ArgumentParser(prog="python -m viettime_server", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--fake", action="store_true", help="no models: canned replies and beeps, to test the website")
    parser.add_argument("--fake-delay", type=float, default=1.0, help="seconds the fake brain pretends to think")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8000, help="plain http: the iPhone setup page, and the website on this PC")
    parser.add_argument("--https-port", type=int, default=8443, help="secure https: the website on the iPhone")
    parser.add_argument("--no-https", action="store_true", help="plain http only (the iPhone's mic won't work, typing will)")
    parser.add_argument("--brain", default=DEFAULT_BRAIN, help="Ollama model, e.g. qwen3:8b or qwen3:4b")
    parser.add_argument("--ollama", default="http://127.0.0.1:11434")
    parser.add_argument("--ears-model", default=DEFAULT_EARS)
    parser.add_argument("--ears-device", default="cuda", choices=["cuda", "cpu"])
    parser.add_argument("--tts-device", default="cpu", choices=["cpu", "cuda"])
    parser.add_argument("--data", type=Path, default=ROOT / "data", help="where history, reply audio and certificates are kept")
    parser.add_argument("--web", type=Path, default=REPO / "web" / "dist", help="the built website")
    args = parser.parse_args(argv)

    ports = [args.port] + ([] if args.no_https else [args.https_port])
    for port in ports:
        if not port_free(args.host, port):
            sys.exit(
                f"Port {port} is already in use. Is another VietTime server window still open? Close it, "
                f"or pick other ports, for example --port {args.port + 1} --https-port {args.https_port + 1}."
            )

    import uvicorn

    from .api import create_app
    from .store import Store
    from .tutor import Tutor

    args.data.mkdir(parents=True, exist_ok=True)
    audio_dir = args.data / "audio"
    shutil.rmtree(audio_dir, ignore_errors=True)  # reply audio is only needed while it plays

    ip = lan_ip()
    certs = None
    if not args.no_https:
        try:
            from .certs import ensure_certs, this_pc_names
        except ImportError as e:
            sys.exit(f"{e}. Run `pip install -r requirements.txt` in this window (it adds what makes the https certificate), then start again.")

        # Makes this PC's certificate authority the first time; after that only when the Wi-Fi address changes.
        certs = ensure_certs(args.data / "certs", this_pc_names(ip), must_cover=[ip, "localhost"])

    ears, brain, voice, info = load_engines(args)
    info["https_port"] = args.https_port if certs else None
    info["certificate_name"] = certs.ca_name if certs else None
    tutor = Tutor(ears, brain, voice, Store(args.data / "viettime.db"), audio_dir)

    def app():
        return create_app(tutor, info, args.web, certs.ca if certs else None)

    plain = uvicorn.Server(uvicorn.Config(app(), host=args.host, port=args.port, log_level="warning"))
    secure = None
    if certs:
        secure = uvicorn.Server(
            uvicorn.Config(
                app(), host=args.host, port=args.https_port, log_level="warning", ssl_certfile=str(certs.cert), ssl_keyfile=str(certs.key)
            )
        )

    print()
    print(f"VietTime server is running ({'practice mode, no models' if args.fake else 'real models'}).")
    print()
    print(f"  On your iPhone, open Safari and go to:  http://{ip}:{args.port}")
    if certs:
        print("     The first time, it walks you through trusting this PC (once, about 2 minutes).")
        print(f"     After that it takes you to the secure address:  https://{ip}:{args.https_port}")
    else:
        print("     Started with --no-https, so the iPhone's mic won't work there. Typing will.")
    print(f"  On this PC, open:  http://localhost:{args.port}")
    if certs and certs.created_ca:
        print(f"\n  Made this PC's security certificate (in {certs.ca.parent}). Set up the iPhone from the address above.")
    elif certs and certs.renewed:
        print(f"\n  This PC's address changed, so the server made a new certificate for {ip}. The iPhone needs nothing new.")

    problem = website_problem(args.web)
    if problem:
        why = "isn't built yet" if problem == "missing" else "changed since it was last built"
        print(f"\n  The website {why}. In a second Command Prompt run:")
        print("     cd VietTime\\web")
        print("     npm install" if problem == "missing" else "     npm install   (only needed if package.json changed)")
        print("     npm run build")
        print("  Then reload the page. No need to restart this window.")

    print("\nLeave this window open. Ctrl+C stops it.\n")
    try:
        if secure:
            # Two addresses: plain http in the background, https in front. Ctrl+C stops the front one and the program.
            threading.Thread(target=plain.run, daemon=True).start()
            secure.run()
        else:
            plain.run()
    finally:
        voice.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
