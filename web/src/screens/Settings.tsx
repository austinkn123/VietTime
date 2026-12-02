import { useEffect, useState } from 'react';

import { ExplainToggle, Notice, SectionTitle, Spinner, TopBar } from '../components/ui';
import type { Health } from '../core/api';
import { api } from '../web/devices';
import { back } from '../web/router';
import { updateSettings, useSettings } from '../web/settings';

export function Settings() {
  const { explainIn } = useSettings();
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.health().then(setHealth, (e: Error) => setError(e.message));
  }, []);

  const secure = window.isSecureContext;

  return (
    <div className="screen">
      <TopBar title="Settings" onBack={() => back()} />
      <main className="page">
        <SectionTitle>Explain corrections in</SectionTitle>
        <ExplainToggle value={explainIn} onChange={(v) => updateSettings({ explainIn: v })} />
        <p className="help">Used in the recap at the end of each conversation. You can switch it there too.</p>

        <SectionTitle>Your PC</SectionTitle>
        {error && <Notice kind="error">{error}</Notice>}
        {!error && !health && <Spinner />}
        {health && (
          <div className="card stack-sm">
            <Fact label="Address" value={location.origin} />
            <Fact label="Mode" value={health.mode === 'fake' ? 'Practice (no models, canned replies, beeps)' : 'Real models'} />
            {health.mode === 'real' && (
              <>
                <Fact label="Ears" value={health.ears} />
                <Fact label="Brain" value={health.brain} />
                <Fact label="Voice" value={health.voice} />
              </>
            )}
            <Fact label="Secure (https)" value={secure ? 'Yes, so the mic can work' : 'No, so the mic is off. Use the https:// address.'} />
          </div>
        )}

        <SectionTitle>Make it feel like an app</SectionTitle>
        <p className="help">
          In Safari, tap Share, then <b>Add to Home Screen</b>. VietTime gets its own icon and opens full screen, without Safari's address bar.
        </p>

        <SectionTitle>Stop the mic question</SectionTitle>
        <p className="help">
          Safari may ask for the microphone each time you open VietTime. To allow it for good: tap the page menu at the left of the address bar (aA), then{' '}
          <b>Website Settings → Microphone → Allow</b>.
        </p>
      </main>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="fact">{value}</div>
    </div>
  );
}
