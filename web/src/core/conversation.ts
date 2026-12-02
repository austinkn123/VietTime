// Everything the talk screen does, apart from drawing it: start a conversation, let the tutor open,
// record while the button is held, send, play the reply, retry, end. No browser-only code here,
// so a future iPhone app can reuse this hook with its own mic and speaker.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { Api, ApiError, Session, Turn } from './api';
import { MicError, type Mic, type Speaker } from './devices';

export const OPENER_DELAY_MS = 3_000; // the tutor speaks first unless Austin presses talk before this
export const MAX_RECORDING_MS = 30_000; // the ears read at most 30 s per turn
export const MIN_RECORDING_MS = 500;
const PROMPT_LIKELY_MS = 1_500; // starting the mic took this long, so a permission prompt was probably showing

export type TalkPhase = 'starting' | 'ready' | 'arming' | 'recording' | 'thinking' | 'failed';

export type Item =
  | { key: string; role: 'learner'; text: string; typed: boolean }
  | { key: string; role: 'tutor'; text: string; audioUrl: string | null; voiceError: string | null };

type Pending = { kind: 'open' } | { kind: 'audio'; wav: Blob } | { kind: 'text'; text: string };

export type LastTurn = { timings: Record<string, number>; roundTrip: number };

// Why a press on the talk button didn't start recording, so a tap is never silently ignored.
const NOT_READY: Partial<Record<TalkPhase, string>> = {
  starting: 'Still connecting to your PC. One sec.',
  thinking: 'Wait for the reply first. Your PC is still working on it.',
  failed: "Not connected to your PC, so the mic can't send anything. Go back and check the server window.",
};

const HOLD_HINT = 'Hold the button the whole time you talk, then let go.';
const BLOCKED_HINT = 'Tap ▶ on the reply to hear it. Safari keeps the sound off until you tap the page once.';

export function micMessage(e: unknown): string {
  if (!(e instanceof MicError)) return `Couldn't start the mic: ${e instanceof Error ? e.message : String(e)}`;
  switch (e.problem) {
    case 'denied':
      return 'Safari isn\'t allowed to use the mic. Tap the page menu at the left of the address bar (aA) → Website Settings → Microphone → Allow. Then try again.';
    case 'insecure':
      return 'The mic only works on the secure https:// address. Open the address the server window shows and follow the setup.';
    case 'unsupported':
      return "This browser can't record audio. On the iPhone, use Safari.";
    case 'no-mic':
      return 'No microphone found.';
    case 'cancelled':
      return '';
    default:
      return `Couldn't start the mic: ${e.message}`;
  }
}

export function useSpeakerState(speaker: Speaker): string | null {
  return useSyncExternalStore(
    (l) => speaker.subscribe(l),
    () => speaker.playingUrl,
  );
}

export function useConversation({ api, topic, mic, speaker }: { api: Api; topic: string; mic: Mic; speaker: Speaker }) {
  const playingUrl = useSpeakerState(speaker);

  const [session, setSession] = useState<Session | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [phase, setPhaseState] = useState<TalkPhase>('starting');
  const [seconds, setSeconds] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [practiceMode, setPracticeMode] = useState(false);
  const [ending, setEnding] = useState(false);
  const [pendingKind, setPendingKind] = useState<Pending['kind'] | null>(null);
  const [lastTurn, setLastTurn] = useState<LastTurn | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  // Refs, because press handlers and timers outlive the render that created them.
  const phaseRef = useRef<TalkPhase>('starting');
  const sessionRef = useRef<Session | null>(null);
  const pressing = useRef(false);
  const phaseStarted = useRef(Date.now());
  const recordStarted = useRef(0);
  const openerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failed = useRef<Pending | null>(null);
  const turns = useRef(0);
  const alive = useRef(true);

  const setPhase = (p: TalkPhase) => {
    phaseRef.current = p;
    phaseStarted.current = Date.now();
    setSeconds(0);
    setPhaseState(p);
  };

  const clearOpener = () => {
    if (openerTimer.current) clearTimeout(openerTimer.current);
    openerTimer.current = null;
  };
  const clearMax = () => {
    if (maxTimer.current) clearTimeout(maxTimer.current);
    maxTimer.current = null;
  };

  // Seconds counter while listening or thinking.
  useEffect(() => {
    if (phase !== 'recording' && phase !== 'thinking') return;
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - phaseStarted.current) / 1000)), 250);
    return () => clearInterval(id);
  }, [phase]);

  // Start a conversation; the tutor opens after a short pause.
  useEffect(() => {
    alive.current = true;
    api.health().then((h) => alive.current && setPracticeMode(h.mode === 'fake'), () => {});
    api.newSession(topic === 'surprise' ? null : topic).then(
      (s) => {
        if (!alive.current) return;
        sessionRef.current = s;
        setSession(s);
        setPhase('ready');
        setHint(`${s.persona.name} will start in a moment, or hold the button and talk first.`);
        openerTimer.current = setTimeout(() => {
          if (turns.current === 0 && phaseRef.current === 'ready') runTurn({ kind: 'open' });
        }, OPENER_DELAY_MS);
      },
      (e: Error) => {
        if (!alive.current) return;
        setError(e.message);
        setPhase('failed');
      },
    );

    // If the phone locks or Safari goes to the background mid-recording, the mic stops; don't leave it hanging.
    const onHidden = () => {
      if (document.visibilityState === 'hidden' && (phaseRef.current === 'recording' || phaseRef.current === 'arming')) {
        pressing.current = false;
        clearMax();
        mic.cancel();
        setPhase('ready');
        setHint('Recording stopped because Safari went to the background. Hold the button to try again.');
      }
    };
    document.addEventListener('visibilitychange', onHidden);

    return () => {
      alive.current = false;
      document.removeEventListener('visibilitychange', onHidden);
      clearOpener();
      clearMax();
      mic.cancel();
      speaker.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runTurn(pending: Pending) {
    const s = sessionRef.current;
    if (!s) return;
    clearOpener();
    setPendingKind(pending.kind);
    setPhase('thinking');
    setHint(null);
    setError(null);
    setCanRetry(false);
    const sentAt = Date.now();
    try {
      let turn: Turn;
      if (pending.kind === 'open') turn = await api.open(s.id);
      else if (pending.kind === 'audio') turn = await api.sendAudio(s.id, pending.wav);
      else turn = await api.sendText(s.id, pending.text);
      if (!alive.current) return;

      failed.current = null;
      turns.current += 1;
      setLastTurn({ timings: turn.timings, roundTrip: (Date.now() - sentAt) / 1000 });
      const audioUrl = turn.audio_url ? api.audioUrl(turn.audio_url) : null;
      const key = String(turn.turn_id);
      setItems((prev) => [
        ...prev,
        ...(turn.heard ? [{ key: `${key}-heard`, role: 'learner' as const, text: turn.heard, typed: pending.kind === 'text' }] : []),
        { key, role: 'tutor', text: turn.reply, audioUrl, voiceError: turn.voice_error },
      ]);
      if (audioUrl) {
        speaker.play(audioUrl).then((ok) => {
          if (!ok && alive.current) setHint(BLOCKED_HINT);
        });
      }
    } catch (e) {
      if (!alive.current) return;
      const err = e as ApiError;
      if (pending.kind === 'open' && err.status === 409) {
        // Austin started talking first; nothing to do.
      } else if (err.status === 422) {
        setHint(err.message); // didn't catch anything; just try again
      } else {
        failed.current = pending;
        setCanRetry(true);
        setError(err.message);
      }
    } finally {
      if (alive.current) setPhase('ready');
    }
  }

  async function pressIn() {
    if (phaseRef.current !== 'ready' || !sessionRef.current) {
      const why = NOT_READY[phaseRef.current];
      if (why) setHint(why);
      return;
    }
    pressing.current = true;
    clearOpener();
    speaker.stop();
    setHint(null);
    setError(null);
    setPhase('arming');

    const asked = Date.now();
    try {
      await mic.start(); // the first time, Safari asks for the mic here
    } catch (e) {
      if (!alive.current) return;
      setPhase('ready');
      const msg = micMessage(e);
      if (msg) setError(msg);
      return;
    }
    if (!alive.current) return mic.cancel();
    if (!pressing.current) {
      // Let go before the mic was on: a quick tap, or the permission prompt was in the way.
      mic.cancel();
      setPhase('ready');
      setHint(Date.now() - asked > PROMPT_LIKELY_MS ? 'The mic is on. Now hold the button while you talk.' : HOLD_HINT);
      return;
    }
    recordStarted.current = Date.now();
    setPhase('recording');
    maxTimer.current = setTimeout(finishRecording, MAX_RECORDING_MS);
  }

  function pressOut() {
    pressing.current = false;
    if (phaseRef.current === 'recording') finishRecording();
  }

  async function finishRecording() {
    if (phaseRef.current !== 'recording') return;
    clearMax();
    setPendingKind('audio');
    setPhase('thinking');
    const heldMs = Date.now() - recordStarted.current;
    let wav: Blob | null = null;
    try {
      wav = await mic.stop();
    } catch (e) {
      if (!alive.current) return;
      setPhase('ready');
      setError(`The recording didn't work: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    if (!alive.current) return;
    if (heldMs < MIN_RECORDING_MS || !wav) {
      setPhase('ready');
      setHint(HOLD_HINT);
      return;
    }
    await runTurn({ kind: 'audio', wav });
  }

  function sendText(text: string): boolean {
    const t = text.trim();
    if (!t || phaseRef.current !== 'ready') return false;
    runTurn({ kind: 'text', text: t });
    return true;
  }

  function retry() {
    if (failed.current && phaseRef.current === 'ready') runTurn(failed.current);
  }

  /** Ends the conversation. Says where to go next, or null to stay (when ending failed). */
  async function end(): Promise<'recap' | 'back' | null> {
    if (ending) return null;
    clearOpener();
    clearMax();
    speaker.stop();
    mic.cancel();
    const s = sessionRef.current;
    if (!s) return 'back';
    setEnding(true);
    try {
      await api.end(s.id);
    } catch (e) {
      setEnding(false);
      if (turns.current === 0) return 'back';
      setError(`Couldn't end the conversation: ${(e as Error).message}`);
      return null;
    }
    return turns.current === 0 ? 'back' : 'recap';
  }

  function togglePlay(url: string) {
    if (playingUrl === url) speaker.stop();
    else speaker.play(url);
  }

  const playing = playingUrl !== null;
  return {
    session,
    items,
    phase,
    seconds,
    hint,
    error,
    practiceMode,
    ending,
    lastTurn,
    canRetry: canRetry && phase === 'ready',
    playingUrl,
    status: statusLine(phase, seconds, pendingKind, playing, session?.persona.name ?? 'The tutor'),
    pressIn,
    pressOut,
    sendText,
    retry,
    end,
    togglePlay,
  };
}

/** One line that always says what's happening right now. */
export function statusLine(phase: TalkPhase, seconds: number, pending: Pending['kind'] | null, playing: boolean, name: string): string {
  switch (phase) {
    case 'starting':
      return 'Connecting to your PC…';
    case 'arming':
      return 'Turning on the mic… start talking when the button turns red.';
    case 'recording':
      return `Recording ${seconds}s. Let go to send.`;
    case 'thinking': {
      const steps = pending === 'audio' ? 'sending your voice → ears → brain → voice' : 'brain → voice';
      return `Your PC is working (${steps}) ${seconds}s`;
    }
    case 'failed':
      return 'Not connected to your PC.';
    case 'ready':
      return playing ? `Playing ${name}'s reply. Hold the button to cut in.` : 'Ready. Hold the button and talk.';
  }
}

/** The server's per-step seconds, plus the full wait on the phone; the gap is the Wi-Fi. */
export function formatLastTurn({ timings, roundTrip }: LastTurn): string {
  const parts = (['ears', 'brain', 'voice'] as const).filter((k) => timings[k] !== undefined).map((k) => `${k} ${timings[k].toFixed(1)}s`);
  const wifi = Math.max(0, roundTrip - (timings.total ?? 0));
  return `Last turn: ${parts.join(' · ')} · Wi-Fi ${wifi.toFixed(1)}s · total ${roundTrip.toFixed(1)}s`;
}
