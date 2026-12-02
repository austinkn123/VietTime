import type { KeyboardEvent, PointerEvent } from 'react';

import type { TalkPhase } from '../core/conversation';
import { Spinner } from './ui';

const LABEL: Record<TalkPhase, string> = {
  starting: 'Getting ready…',
  ready: 'Hold to talk',
  arming: 'Turning on the mic…',
  recording: 'Listening…',
  thinking: 'Thinking…',
  failed: 'Not connected',
};

/**
 * Hold to talk. Built on pointer events, which cover a finger, a mouse and a pen alike. The CSS turns off what iOS
 * normally does on a long press (select text, magnify, show a menu), and "pointer capture" keeps the button
 * listening even if your finger slides off it, so letting go anywhere still sends.
 */
export function TalkButton({
  phase,
  seconds,
  onPressIn,
  onPressOut,
}: {
  phase: TalkPhase;
  seconds: number;
  onPressIn: () => void;
  onPressOut: () => void;
}) {
  const listening = phase === 'recording';
  const busy = phase === 'starting' || phase === 'thinking' || phase === 'failed';
  const label = listening ? `Listening… ${seconds}s · let go to send` : phase === 'thinking' ? `Thinking… ${seconds}s` : LABEL[phase];

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onPressIn();
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>, pressed: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (e.repeat) return;
    if (pressed) onPressIn();
    else onPressOut();
  };

  return (
    <div className="talk-wrap">
      {/* Never `disabled`: a disabled button drops taps silently. The screen says why it can't record yet. */}
      <button
        className={`talk-button${listening ? ' listening' : ''}${phase === 'arming' ? ' arming' : ''}${busy ? ' busy' : ''}`}
        aria-label="Hold to talk"
        aria-busy={phase === 'thinking'}
        onPointerDown={down}
        onPointerUp={onPressOut}
        onPointerCancel={onPressOut}
        onLostPointerCapture={onPressOut}
        onKeyDown={(e) => key(e, true)}
        onKeyUp={(e) => key(e, false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {phase === 'thinking' || phase === 'starting' ? <Spinner big /> : <span className="mic-icon" />}
      </button>
      <div className={`talk-label${listening ? ' live' : ''}`}>{label}</div>
    </div>
  );
}
