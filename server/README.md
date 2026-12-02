# Server (runs on your PC)

The server does two jobs. It serves the [website](../web) you open on the iPhone. And when the website sends your voice, it turns it into text (ears), writes the tutor's reply and quiet corrections (brain), turns the reply into Southern speech (voice), and saves the text of each conversation in `data/viettime.db`. Your recordings are deleted right after they're transcribed.

It has two modes:

| Mode | Start it with | What you get |
| --- | --- | --- |
| Practice | `python -m viettime_server --fake` | No models and no GPU. Canned replies and beeps, so you can test the website itself. |
| Real | `python -m viettime_server` | PhoWhisper, Qwen3 8B and VieNeu-TTS, the same models Step 0 tests. |

## Setup (Windows, one time)

You need [Python 3.12](https://www.python.org/downloads/) and [Git](https://git-scm.com/download/win). In Command Prompt:

```
cd VietTime\server
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

That's enough for practice mode. Also build the website once (see [web/README.md](../web/README.md)). For the real models, also:

1. Install [Ollama](https://ollama.com/download) and run `ollama pull qwen3:8b`.
2. Install PyTorch with CUDA **before** the models (the default PyPI build is CPU-only):
   ```
   pip install torch==2.8.0 torchaudio==2.8.0 --index-url https://download.pytorch.org/whl/cu128
   pip install -r requirements-models.txt
   ```

If you already set up Step 0, you can skip step 2 by reusing its environment: run `..\spike\.venv\Scripts\activate` instead, then `pip install -r requirements.txt`.

**Already set up before the website?** Run `pip install -r requirements.txt` once more (inside the activated environment). It adds `cryptography`, which makes the https certificate.

## Run it

```
cd VietTime\server
.venv\Scripts\activate
python -m viettime_server --fake
```

Drop `--fake` for the real models. The first real start downloads PhoWhisper and VieNeu (a few GB). When it's ready it prints where to go, for example:

```
  On your iPhone, open Safari and go to:  http://192.168.40.50:8000
     The first time, it walks you through trusting this PC (once, about 2 minutes).
     After that it takes you to the secure address:  https://192.168.40.50:8443
  On this PC, open:  http://localhost:8000
```

Leave the window open while you practice. **The first time**, Windows asks whether Python may use the network: tick **Private networks** and allow it, or your phone can't reach it.

### The two addresses

| Address | What it's for |
| --- | --- |
| `http://<PC>:8000` | Where you start. On the iPhone it shows the one-time setup and the certificate download, then moves you to the secure address. On the PC (`localhost`) it's the full website, mic included. |
| `https://<PC>:8443` | The website on the iPhone. Secure, so Safari allows the mic. Add this one to the Home Screen. |

Both serve the same website and the same API. Safari only allows the mic on a secure (https) page, and https needs a certificate. So on its first start the server makes its own certificate authority in `data\certs`, and uses it to sign a certificate for the PC's address. The iPhone installs the authority once. If the PC's Wi-Fi address changes, the server signs a new certificate with the same authority, so the iPhone needs nothing new. [web/README.md](../web/README.md#what-happens-under-the-hood) explains this step by step.

`data\certs\ca-key.pem` is the authority's secret key. Keep `data\` private (it's already left out of git).

## Options

```
python -m viettime_server --brain qwen3:4b        # a smaller, faster brain
python -m viettime_server --tts-device cuda       # voice on the GPU instead of the CPU
python -m viettime_server --ears-device cpu       # free GPU memory for the brain
python -m viettime_server --fake --fake-delay 5   # practice mode, pretending replies take 5 s
python -m viettime_server --port 8001 --https-port 8444   # if 8000 or 8443 is taken
python -m viettime_server --no-https              # plain http only: the iPhone mic won't work, typing will
```

## If something fails

| Symptom | Fix |
| --- | --- |
| The iPhone can't open the address, or the website says it can't reach your PC | Check the phone is on the same Wi-Fi as the PC, and the address matches what the server printed. In Windows Settings → Network & internet → Wi-Fi → your network, set the network profile to **Private**. If you denied the firewall prompt, open "Allow an app through Windows Firewall" and tick Private for Python. |
| `Port 8000 is already in use` | Another server window is still open; close it. Or start with `--port 8001 --https-port 8444`. |
| The website says it isn't built, or the window says it changed since it was last built | In `VietTime\web`, run `npm install` and `npm run build`, then reload the page. |
| `No module named 'cryptography'` | Run `pip install -r requirements.txt` in the activated environment. |
| The iPhone setup page never moves on | See [web/README.md](../web/README.md#if-somethings-off). |
| `Couldn't reach the brain` at start | Open the Ollama app, and run `ollama pull qwen3:8b` once. |
| `only N% of the brain fits on the GPU` | Replies will be slow. Try `--ears-device cpu` or `--brain qwen3:4b`. |
| Replies show but have no sound | The voice failed; the server window shows why. Text keeps working. |

Anything else: paste the server window's output into the project thread.

## How it fits together

| File | What |
| --- | --- |
| `viettime_server/api.py` | The HTTP endpoints the website calls, the reply audio, the certificate download, and the website itself |
| `viettime_server/certs.py` | Makes the certificate authority and the https certificate |
| `viettime_server/tutor.py` | One turn: hear, reply, speak, save. Also builds the recap. |
| `viettime_server/engines.py` | The real ears, brain and voice, each swappable |
| `viettime_server/fakes.py` | Stand-ins for practice mode and tests |
| `viettime_server/prompts.py`, `personas.py` | The tutor's instructions and the six personas |
| `viettime_server/store.py` | Conversation history in SQLite |

`pytest` runs the server tests (no models needed).
