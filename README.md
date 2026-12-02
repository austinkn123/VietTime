# VietTime

A private website for practicing Southern (Saigon) Vietnamese by talking out loud on an iPhone. It runs for free on a home PC: the PC serves the website to Safari, and three local models on the PC hear you, reply as a Southern-speaking tutor who quietly corrects you, and speak the reply.

The full plan, including phases, personas and architecture, is in the [Vietnamese Trainer Plan](https://claude.ai/artifact/H9qd9t5zZh54ZzNRLCtCJ6).

## Where things are

| Folder | What |
| --- | --- |
| [`web/`](web/) | The website you open on the iPhone. Push to talk, replies with audio, recap, history. Can be added to the Home Screen like an app. |
| [`server/`](server/) | The PC server: serves the website, plus ears, brain and voice behind a small HTTP API, and a practice mode with no models |
| [`spike/`](spike/) | Step 0: a test run proving the three models fit and perform on the PC |

## Try it

1. Set up the server: [server/README.md](server/README.md).
2. Build the website once: [web/README.md](web/README.md).
3. Start the server in practice mode (`python -m viettime_server --fake`) and open the address it prints in Safari on the iPhone. The first time, the page walks you through trusting your PC (about 2 minutes).
4. Once Step 0 passes, restart the server without `--fake` for the real models.

The iPhone app used to run in Expo Go. It was replaced by the website because Expo Go was hard to connect and troubleshoot; the last version is in git history (commit `bdefb85`).
