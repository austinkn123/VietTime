import { useCallback, useEffect, useState } from 'react';

import { Button, formatDate, Loading, Notice, TopBar } from '../components/ui';
import type { Session } from '../core/api';
import { api } from '../web/devices';
import { back, go } from '../web/router';

export function History() {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api.sessions().then(setSessions, (e: Error) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  return (
    <div className="screen">
      <TopBar title="History" onBack={() => back()} />
      <main className="page">
        {error && (
          <div className="stack">
            <Notice kind="error">{error}</Notice>
            <Button title="Try again" onClick={load} />
          </div>
        )}
        {!error && !sessions && <Loading />}
        {sessions && sessions.length === 0 && <p className="empty center">No conversations yet.</p>}
        {sessions && (
          <div className="stack-sm">
            {sessions.map((s) => (
              <button key={s.id} className="card card-button" onClick={() => go(`/recap/${s.id}`)}>
                <span className="card-topic">{s.persona.name}</span>
                <span className="card-pronouns">
                  {s.persona.topic} · {formatDate(s.started_at)} · {s.turn_count} lines
                </span>
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
