# The website

What you open on the iPhone. The [server](../server) on your PC serves it, does the listening, thinking and speaking, and keeps the history. There's nothing to install on the phone: no Expo Go, no account, no QR code.

## Setup on the PC (one time)

1. Install [Node.js LTS](https://nodejs.org/) (version 22 or newer) if it isn't there yet. You installed it for the old Expo app, so it's probably there: `node --version` tells you.
2. Build the website. In Command Prompt:
   ```
   cd VietTime\web
   npm install
   npm run build
   ```
   This writes the finished site into `web\dist`. The server serves whatever is in there.

Do `npm run build` again whenever the website's code changes (after a `git pull` that touched `web\`). The server window tells you when the build is missing or older than the code. You don't need to restart the server after a build; reloading the page is enough.

## Run it

1. Start the server (see [server/README.md](../server/README.md)):
   ```
   cd VietTime\server
   .venv\Scripts\activate
   python -m viettime_server --fake
   ```
   Drop `--fake` once you want the real models. It prints the address to open, like `http://192.168.40.50:8000`.
2. On the iPhone, open **Safari** (not Chrome: only Safari can install the certificate in the next step) and go to that address.
3. **The first time only**, the page walks you through trusting your PC. About 2 minutes:
   1. Tap **Download the certificate**. Safari says "This website is trying to download a configuration profile". Tap **Allow**, then **Close**.
   2. Open the **Settings** app. Tap **Profile Downloaded** near the top (or General → VPN & Device Management → "VietTime on *your PC's name*"). Tap **Install**, enter your passcode, tap **Install** again.
   3. In Settings, go to General → About → **Certificate Trust Settings** (at the very bottom). Turn on **VietTime on *your PC's name*** and tap **Continue**.
   4. Go back to Safari. The page notices within a few seconds and moves you to the secure address, `https://…:8443`.
4. On the secure page, tap Share → **Add to Home Screen**. From then on, VietTime opens from its own icon, full screen.
5. Allow the microphone when Safari asks. To stop Safari asking every time: tap the page menu at the left of the address bar (aA) → **Website Settings** → **Microphone** → **Allow**.

On the PC itself you can open `http://localhost:8000` in any browser, mic included, with no certificate step. That's handy to check whether a problem is the phone or the server.

## Using it

Same as the old app:

- Pick a topic, or **Surprise me** for someone different from last time.
- The tutor starts talking after about 3 seconds. To go first, hold the button before then.
- **Hold** the big button while you talk and **let go** to send. The button turns red when it's really recording; start talking then. Sliding your finger off the button still sends when you let go.
- The line above the button always says what's happening: connecting, turning on the mic, recording, your PC working (ears, brain, voice), or playing. After each reply it shows how long each step took and how much was Wi-Fi.
- Tap ▶ to hear a reply again. Stuck on a word? Ask in English: "How do you say deadline?"
- **Type instead** lets you type a turn.
- **End** shows the recap: what to say better (with the reason in English, Vietnamese or both) and new words, each with ▶.
- **History** on the home screen has every past conversation.

## If something's off

| What you see | Why, and the fix |
| --- | --- |
| "Set up this iPhone" never moves on | The certificate isn't fully trusted. Check step 3 above: installing the profile isn't enough, the switch in Certificate Trust Settings must be on. Then tap **Check now**. |
| Safari says "This Connection Is Not Private" | You opened the `https://` address before trusting the certificate. Open the `http://…:8000` address instead and do the setup. |
| "Can't reach your PC" | The server window is closed, or the phone isn't on the home Wi-Fi. Also see [server/README.md](../server/README.md#if-something-fails) for the Windows firewall. |
| The page says the website isn't built yet | Run `npm install` and `npm run build` in `VietTime\web`, then reload. |
| Changes don't show after a `git pull` | Run `npm run build` again, then reload. |
| "Safari isn't allowed to use the mic" | Page menu (aA) → Website Settings → Microphone → Allow. If that's greyed out, check Settings → Safari → Microphone (on iOS 18 and later: Settings → Apps → Safari → Microphone). |
| The reply shows but doesn't play | Safari keeps sound off until you've tapped the page once. Tap ▶ on the reply; the next ones play by themselves. Also check the volume buttons (the silent switch doesn't matter). |
| The PC's address changed | The server window shows the new one and makes a new certificate for it by itself. The iPhone needs no new setup, but a Home Screen icon still points at the old address, so add it again. |

## What happens under the hood

**Serving the site.** `npm run build` turns the TypeScript and React code in `src` into a few plain files (one HTML page, one script, one stylesheet) in `dist`. The Python server hands those files to Safari like any website does, from the same address as its API. Because the page and the API come from the same place, the site never needs to be told the server's address.

**Two addresses.** The server listens twice. Port 8000 is plain `http`, and port 8443 is secure `https`. They're the same website and the same API. The `http` one exists so the iPhone has somewhere to start before it trusts the PC: it shows the setup page and the certificate download.

**Why https, and the certificate.** Safari only lets a website use the microphone over a secure connection. "Secure" means the site shows a certificate that proves who it is, signed by an authority the iPhone trusts. Public websites get theirs from companies Apple trusts, but none will sign one for an address inside your home. So on its first start the server makes its own small certificate authority, "VietTime on *your PC's name*" (the files are in `server\data\certs`). It uses that authority to sign a certificate for your PC's Wi-Fi address. Installing the authority on the iPhone and switching on full trust tells iOS: anything this authority signs is genuine. After that Safari shows a normal padlock, and the mic is allowed. If the PC's address changes, the server signs a new certificate with the same authority, so the iPhone keeps trusting it.

The one thing to keep in mind is that the authority's secret key, `server\data\certs\ca-key.pem`, could sign a certificate for any website, and your iPhone would believe it. It never leaves your PC and isn't in git. Don't share that folder. To undo it all, delete the profile on the iPhone (Settings → General → VPN & Device Management) and delete `server\data\certs`.

**Recording.** When you press the button, the site asks Safari for the mic, and Safari's built-in recorder starts. It records a compressed file (AAC on the iPhone). When you let go, the mic is switched off completely and the site decodes the recording back to raw sound, converted to 16 kHz mono (what the ears model reads). It packs that into a WAV file and uploads it to the server, the same kind of file the old app sent. The server didn't change.

**Playing replies.** iPhone Safari won't start sound by itself, only during a tap. Replies arrive seconds after you let go, which no longer counts as a tap. So the site keeps one audio player, and on your first tap anywhere it plays a tiny silent clip through it. From then on Safari lets that player start on its own, and every reply plays through it. It's a normal audio player rather than the Web Audio API, because normal players ignore the silent switch, like the old app did.

**Screens.** The part of the address after `#` says which screen is showing (`#/talk/family`, `#/recap/12`). That part never goes to the server, so it always serves the same single page, and Safari's back swipe moves between screens.

**Nothing stays on the phone** except the "explain corrections in" choice. History, recaps and audio live on the PC.

## How the code is organized

| Folder | What | Reused by a future app? |
| --- | --- | --- |
| `src/core` | The server client (`api.ts`) and the whole conversation flow (`conversation.ts`): opener timer, hold-to-talk, retries, status line, timings. Plain TypeScript and React hooks, no browser-only code. | Yes, as is |
| `src/web` | The browser parts: mic (`mic.ts`), speaker (`speaker.ts`), screen switching, saved settings | No; an app gets its own mic and speaker |
| `src/screens`, `src/components` | What each screen looks like | Partly: an app would redraw these |

`src/core/devices.ts` defines what the conversation needs from a mic and a speaker. The website plugs in browser versions. Turning this into a real app later means either wrapping this same website in an app shell (for example Capacitor, no rewrite) or writing a React Native app that plugs native mic and speaker code into `src/core`. Both still need a Mac or a paid Apple developer account to install, which is why it's a website for now.

## For development

```
npm run typecheck   # TypeScript check
npm run build       # build into dist/
npm run dev         # live-reloading copy on http://localhost:5173, using the server already running on port 8000
```
