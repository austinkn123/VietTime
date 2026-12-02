// Shown when the site is opened over plain http:// from another device (the iPhone). Safari won't allow the mic
// there, so this walks through trusting the PC's certificate once, then moves to the secure https:// address.

import { useEffect, useState } from 'react';

import { Button, Notice, Spinner, TopBar } from '../components/ui';
import type { Health } from '../core/api';
import { api } from '../web/devices';

type Check = 'checking' | 'not-yet' | 'trusted';

const CHECK_EVERY_MS = 3_000;

export function Setup({ onSkip }: { onSkip: () => void }) {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<Check>('checking');
  const [tries, setTries] = useState(0);

  useEffect(() => {
    api.health().then(setHealth, (e: Error) => setError(e.message));
  }, []);

  const port = health?.https_port ?? null;
  const secureUrl = port ? `https://${location.hostname}:${port}` : null;

  // Try the secure address every few seconds. It only answers once this phone trusts the PC's certificate;
  // until then Safari refuses the connection, which is exactly what we're checking for.
  useEffect(() => {
    if (!secureUrl) return;
    let stop = false;
    const tryOnce = async () => {
      try {
        const r = await fetch(`${secureUrl}/api/health`, { cache: 'no-store' });
        if (stop) return;
        if (r.ok) {
          setCheck('trusted');
          location.replace(`${secureUrl}/${location.hash}`);
          return;
        }
      } catch {}
      if (!stop) setCheck('not-yet');
    };
    tryOnce();
    const id = setInterval(tryOnce, CHECK_EVERY_MS);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [secureUrl, tries]);

  const name = health?.certificate_name ?? 'VietTime';

  return (
    <div className="screen">
      <TopBar title="Set up this iPhone" />
      <main className="page setup">
        {error && <Notice kind="error">{error}</Notice>}
        {health && !port && (
          <Notice kind="warn">
            The server was started with --no-https, so there's no secure address and Safari will keep the mic off. Restart it without --no-https to set this up.
          </Notice>
        )}

        {port && (
          <>
            <p className="lead">
              One time only, about 2 minutes. Safari only lets a website use the microphone over a secure (https) connection. Your PC made its own security
              certificate. Installing it tells this iPhone “trust my PC”.
            </p>

            <div className={`setup-check ${check}`} aria-live="polite">
              {check === 'trusted' ? (
                'This iPhone trusts your PC. Opening VietTime…'
              ) : check === 'checking' ? (
                <>
                  <Spinner /> Checking whether this iPhone trusts your PC…
                </>
              ) : (
                <>Not trusted yet. This page checks again by itself every few seconds.</>
              )}
            </div>

            <ol className="steps">
              <li>
                <a className="btn btn-primary" href="/setup/viettime-ca.crt">
                  Download the certificate
                </a>
                <span>
                  Safari says “This website is trying to download a configuration profile”. Tap <b>Allow</b>, then <b>Close</b>.
                </span>
              </li>
              <li>
                Open the <b>Settings</b> app. Tap <b>Profile Downloaded</b> near the top. (Not there? Go to General → VPN &amp; Device Management → “{name}”.) Tap{' '}
                <b>Install</b>, enter your passcode, and tap <b>Install</b> again.
              </li>
              <li>
                In Settings, go to General → About → <b>Certificate Trust Settings</b> (at the very bottom). Turn on <b>“{name}”</b> and tap <b>Continue</b>.
              </li>
              <li>Come back to Safari. This page notices and opens VietTime on its own.</li>
            </ol>

            <Button title="Check now" kind="secondary" onClick={() => setTries((t) => t + 1)} />

            <p className="help gap-top-xl">
              Then, on the secure page, tap Share → <b>Add to Home Screen</b> so VietTime opens like an app.
            </p>
          </>
        )}

        <p className="help gap-top-xl">
          On the PC itself, open <b>http://localhost:{location.port || '8000'}</b> instead; it needs none of this.
        </p>
        <button className="link" onClick={onSkip}>
          Use it here anyway, typing only (no mic)
        </button>
      </main>
    </div>
  );
}
