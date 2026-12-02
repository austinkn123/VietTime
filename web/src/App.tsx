import { useState } from 'react';

import { History } from './screens/History';
import { Home } from './screens/Home';
import { Recap } from './screens/Recap';
import { Settings } from './screens/Settings';
import { Setup } from './screens/Setup';
import { Talk } from './screens/Talk';
import { useRoute } from './web/router';

const SKIP_KEY = 'viettime.skip-setup';

function skippedSetup(): boolean {
  try {
    return sessionStorage.getItem(SKIP_KEY) === '1';
  } catch {
    return false;
  }
}

export function App() {
  const route = useRoute();
  // Plain http:// from another device: Safari keeps the mic off there, so set up https first.
  // (http://localhost on the PC itself counts as secure, so it skips this.)
  const [skip, setSkip] = useState(skippedSetup);

  if (!window.isSecureContext && !skip) {
    return (
      <Setup
        onSkip={() => {
          try {
            sessionStorage.setItem(SKIP_KEY, '1');
          } catch {}
          setSkip(true);
        }}
      />
    );
  }

  switch (route.name) {
    case 'talk':
      return <Talk key={route.topic} topic={route.topic} />;
    case 'recap':
      return <Recap key={route.id} id={route.id} />;
    case 'history':
      return <History />;
    case 'settings':
      return <Settings />;
    default:
      return <Home />;
  }
}
