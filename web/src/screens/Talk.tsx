import { useEffect, useRef, useState } from 'react';

import { LearnerBubble, ThinkingBubble, TutorBubble } from '../components/Bubble';
import { TalkButton } from '../components/TalkButton';
import { Button, Notice, TopBar } from '../components/ui';
import { formatLastTurn, useConversation } from '../core/conversation';
import { api, mic, speaker } from '../web/devices';
import { back, go } from '../web/router';

export function Talk({ topic }: { topic: string }) {
  const c = useConversation({ api, topic, mic, speaker });
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const chat = useRef<HTMLDivElement>(null);

  // Keep the newest line in view.
  useEffect(() => {
    chat.current?.scrollTo({ top: chat.current.scrollHeight, behavior: 'smooth' });
  }, [c.items.length, c.phase]);

  const end = async () => {
    const next = await c.end();
    if (next === 'recap' && c.session) go(`/recap/${c.session.id}`, { replace: true });
    else if (next === 'back') back();
  };

  const send = () => {
    if (c.sendText(draft)) setDraft('');
  };

  const persona = c.session?.persona;

  return (
    <div className="talk">
      <TopBar
        title={persona?.name ?? ''}
        right={
          <button className="link danger" onClick={end}>
            {c.ending ? 'Ending…' : 'End'}
          </button>
        }
      />

      {c.practiceMode && (
        <div className="fake-banner">
          <strong>PRACTICE MODE: no real models</strong>
          <span>
            The server was started with --fake. It ignores your voice, answers with canned lines, and beeps instead of speaking. Restart it without --fake for the real
            thing.
          </span>
        </div>
      )}

      <div className="chat" ref={chat}>
        {persona && (
          <div className="intro">
            <div className="intro-title">
              {persona.name}, {persona.description}
            </div>
            <div className="intro-sub">
              You say “{persona.austin_calls_them}” and call yourself “{persona.austin_self}”. English is fine when you're stuck, like “How do you say…?”
            </div>
          </div>
        )}
        {c.items.map((it) =>
          it.role === 'learner' ? (
            <LearnerBubble key={it.key} text={it.text} typed={it.typed} fake={c.practiceMode} />
          ) : (
            <TutorBubble
              key={it.key}
              name={persona?.name ?? ''}
              text={it.text}
              note={it.voiceError ? 'No audio this time (the voice failed on the PC).' : null}
              playing={!!it.audioUrl && c.playingUrl === it.audioUrl}
              onPlay={it.audioUrl ? () => c.togglePlay(it.audioUrl!) : undefined}
            />
          ),
        )}
        {c.phase === 'thinking' && persona && <ThinkingBubble name={persona.name} />}
      </div>

      <div className="bottom">
        <div className="status" aria-live="polite">
          <div className="status-now">{c.status}</div>
          {c.lastTurn && <div className="status-last">{formatLastTurn(c.lastTurn)}</div>}
        </div>
        {c.hint && <div className="hint">{c.hint}</div>}
        {c.error && (
          <div className="stack-sm full">
            <Notice kind="error">{c.error}</Notice>
            {c.canRetry && <Button title="Try again" kind="secondary" onClick={c.retry} />}
            {c.phase === 'failed' && <Button title="Back" kind="secondary" onClick={() => back()} />}
          </div>
        )}

        {typing && (
          <form
            className="type-row"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Type instead (Vietnamese or English)"
              enterKeyHint="send"
              autoComplete="off"
              disabled={c.phase !== 'ready'}
            />
            <Button title="Send" onClick={send} disabled={!draft.trim() || c.phase !== 'ready'} />
          </form>
        )}

        <TalkButton phase={c.phase} seconds={c.seconds} onPressIn={c.pressIn} onPressOut={c.pressOut} />

        <button className="link" onClick={() => setTyping((t) => !t)}>
          {typing ? 'Hide typing' : 'Type instead'}
        </button>
      </div>
    </div>
  );
}
