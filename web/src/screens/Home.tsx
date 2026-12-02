import { useCallback, useEffect, useState } from 'react';

import { Button, capitalize, Loading, Notice, SectionTitle, TopBar } from '../components/ui';
import type { Health, Persona } from '../core/api';
import { api } from '../web/devices';
import { go } from '../web/router';

type Load = { state: 'loading' } | { state: 'ok'; health: Health; topics: Persona[] } | { state: 'error'; message: string };

export function Home() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  const refresh = useCallback(() => {
    setLoad({ state: 'loading' });
    Promise.all([api.health(), api.topics()])
      .then(([health, topics]) => setLoad({ state: 'ok', health, topics }))
      .catch((e: Error) => setLoad({ state: 'error', message: e.message }));
  }, []);

  useEffect(refresh, [refresh]);

  const start = (topic: string) => go(`/talk/${encodeURIComponent(topic)}`);

  return (
    <div className="screen">
      <TopBar title="VietTime" />
      <main className="page">
        <p className="lead">Talk out loud in Southern Vietnamese. Pick who to talk to.</p>

        {load.state === 'loading' && <Loading />}

        {load.state === 'error' && (
          <div className="stack">
            <Notice kind="error">{load.message}</Notice>
            <Button title="Try again" onClick={refresh} />
          </div>
        )}

        {load.state === 'ok' && (
          <>
            {load.health.mode === 'fake' && (
              <div className="gap-top">
                <Notice kind="warn">Practice mode: the server is using stand-ins, so replies are canned and the voice is beeps.</Notice>
              </div>
            )}

            <button className="surprise" onClick={() => start('surprise')}>
              <span className="surprise-title">Surprise me</span>
              <span className="surprise-sub">Someone different from last time</span>
            </button>

            <SectionTitle>Topics</SectionTitle>
            <div className="stack-sm">
              {load.topics.map((p) => (
                <button key={p.key} className="card card-button" onClick={() => start(p.key)}>
                  <span className="card-topic">{capitalize(p.topic)}</span>
                  <span className="card-who">
                    {p.name}, {p.description}
                  </span>
                  <span className="card-pronouns">
                    You say “{p.austin_calls_them}” and call yourself “{p.austin_self}”
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        <div className="row gap-top-xl">
          <Button title="History" kind="secondary" grow onClick={() => go('/history')} />
          <Button title="Settings" kind="secondary" grow onClick={() => go('/settings')} />
        </div>
      </main>
    </div>
  );
}
