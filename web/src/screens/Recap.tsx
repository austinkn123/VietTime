import { useCallback, useEffect, useState } from 'react';

import { LearnerBubble, TutorBubble } from '../components/Bubble';
import { Button, capitalize, ExplainToggle, formatDate, Loading, Notice, PlayButton, SectionTitle, TopBar } from '../components/ui';
import type { Correction, Transcript } from '../core/api';
import { useSpeakerState } from '../core/conversation';
import { api, speaker } from '../web/devices';
import { back, go } from '../web/router';
import { updateSettings, useSettings, type ExplainIn } from '../web/settings';

type Sound = { playing: boolean; busy: boolean; onClick: () => void; label: string };

export function Recap({ id }: { id: number }) {
  const { explainIn } = useSettings();
  const playingUrl = useSpeakerState(speaker);
  const [data, setData] = useState<Transcript | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState<string | null>(null); // text being turned into audio
  const [spoken, setSpoken] = useState<Record<string, string>>({}); // text -> audio url

  const load = useCallback(() => {
    setError(null);
    api.session(id).then(setData, (e: Error) => setError(e.message));
  }, [id]);

  useEffect(load, [load]);
  useEffect(() => () => speaker.stop(), []);

  const say = async (text: string) => {
    if (!data) return;
    const url = spoken[text];
    if (url) return playingUrl === url ? speaker.stop() : void speaker.play(url);
    setSpeaking(text);
    try {
      const { audio_url } = await api.speak(text, data.session.persona.key);
      const full = api.audioUrl(audio_url);
      setSpoken((s) => ({ ...s, [text]: full }));
      speaker.play(full);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSpeaking(null);
    }
  };

  const sound = (text: string): Sound => ({
    playing: !!spoken[text] && playingUrl === spoken[text],
    busy: speaking === text,
    onClick: () => say(text),
    label: `Hear “${text}”`,
  });

  const title = data?.session.persona.name ?? 'Recap';

  return (
    <div className="screen">
      <TopBar title={title} onBack={() => back('/history')} />
      <main className="page">
        {!data && error && (
          <div className="stack">
            <Notice kind="error">{error}</Notice>
            <Button title="Try again" onClick={load} />
          </div>
        )}
        {!data && !error && <Loading />}
        {data && <RecapBody data={data} error={error} explainIn={explainIn} sound={sound} />}
      </main>
    </div>
  );
}

function RecapBody({ data, error, explainIn, sound }: { data: Transcript; error: string | null; explainIn: ExplainIn; sound: (text: string) => Sound }) {
  const { session, recap, turns } = data;
  return (
    <>
      <p className="meta">
        {capitalize(session.persona.topic)} · {formatDate(session.started_at)} · you talked {recap.learner_turns} {recap.learner_turns === 1 ? 'time' : 'times'}
      </p>
      {error && <Notice kind="error">{error}</Notice>}

      <SectionTitle>Say it better</SectionTitle>
      {recap.corrections.length === 0 ? (
        <p className="empty">No corrections this time.</p>
      ) : (
        <>
          <ExplainToggle value={explainIn} onChange={(v) => updateSettings({ explainIn: v })} />
          <div className="stack-sm gap-top">
            {recap.corrections.map((c, i) => (
              <CorrectionCard key={i} c={c} explainIn={explainIn} sound={sound(c.better)} />
            ))}
          </div>
        </>
      )}

      <SectionTitle>New words</SectionTitle>
      {recap.new_words.length === 0 ? (
        <p className="empty">No new words this time. Ask “How do you say…?” in English to get some.</p>
      ) : (
        <div className="stack-sm">
          {recap.new_words.map((w) => (
            <div key={w.word} className="card row">
              <div className="grow">
                <div className="word">{w.word}</div>
                <div className="meaning">{w.meaning_en}</div>
              </div>
              <PlayButton {...sound(w.word)} />
            </div>
          ))}
        </div>
      )}

      <SectionTitle>Conversation</SectionTitle>
      <div className="stack">
        {turns.map((t, i) => (t.role === 'learner' ? <LearnerBubble key={i} text={t.text} /> : <TutorBubble key={i} name={session.persona.name} text={t.text} />))}
      </div>

      <div className="gap-top-xl">
        <Button title={`Talk with ${session.persona.name} again`} onClick={() => go(`/talk/${session.persona.key}`, { replace: true })} />
      </div>
    </>
  );
}

function CorrectionCard({ c, explainIn, sound }: { c: Correction; explainIn: ExplainIn; sound: Sound }) {
  return (
    <div className="card">
      <div className="row">
        <div className="grow">
          <div className="label">You said</div>
          <div className="was">{c.said}</div>
          <div className="label gap-top-sm">Better</div>
          <div className="better">{c.better}</div>
        </div>
        <PlayButton {...sound} />
      </div>
      {(explainIn === 'en' || explainIn === 'both') && c.why_en ? <p className="why">{c.why_en}</p> : null}
      {(explainIn === 'vi' || explainIn === 'both') && c.why_vi ? <p className="why">{c.why_vi}</p> : null}
      {c.in ? <p className="from">From: “{c.in}”</p> : null}
    </div>
  );
}
