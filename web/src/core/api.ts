// Client for the VietTime server running on the PC (server/viettime_server/api.py).
// Plain TypeScript with no browser-only parts, so a future iPhone app can reuse it as is.

export type Persona = {
  key: string;
  topic: string;
  name: string;
  description: string;
  austin_calls_them: string;
  austin_self: string;
};

export type Correction = {
  said: string;
  better: string;
  why_en: string;
  why_vi: string;
  in?: string | null; // the whole sentence it came from (recap only)
};

export type NewWord = { word: string; meaning_en: string };

export type Turn = {
  heard: string | null;
  reply: string;
  audio_url: string | null;
  voice_error: string | null;
  corrections: Correction[];
  new_words: NewWord[];
  timings: Record<string, number>;
  turn_id: number;
};

export type Session = {
  id: number;
  persona: Persona;
  started_at: string;
  ended_at: string | null;
  turn_count: number;
};

export type Recap = { learner_turns: number; corrections: Correction[]; new_words: NewWord[] };

export type Transcript = {
  session: Session;
  turns: { role: 'learner' | 'tutor'; text: string; created_at: string }[];
  recap: Recap;
};

export type Health = {
  ok: boolean;
  mode: 'fake' | 'real';
  brain: string;
  ears: string;
  voice: string;
  https_port?: number | null; // where the secure address listens; null if the server runs without https
  certificate_name?: string | null; // how the certificate is listed in iPhone Settings
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number | null,
  ) {
    super(message);
  }
}

const QUICK = 10_000;
const TURN = 180_000; // the first real turn can be slow while the models warm up

/**
 * `base` is the server's address. The website is served by the server itself, so it passes '' (same address).
 * An app built later would pass the PC's address instead.
 */
export function makeApi(base = '') {
  async function call<T>(path: string, init: RequestInit = {}, timeout = QUICK): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let res: Response;
    try {
      res = await fetch(base + path, { ...init, signal: controller.signal });
    } catch (e) {
      const why = controller.signal.aborted ? 'Your PC took too long to answer.' : "Can't reach your PC.";
      const detail = controller.signal.aborted ? '' : ` (${e instanceof Error ? e.message : String(e)})`;
      throw new ApiError(`${why} Is the server window still open on the PC, and is your phone on the home Wi-Fi?${detail}`, null);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      let detail = `The server answered ${res.status}.`;
      try {
        const body = await res.json();
        if (typeof body.detail === 'string') detail = body.detail;
      } catch {}
      throw new ApiError(detail, res.status);
    }
    return (await res.json()) as T;
  }

  const json = (body: unknown): RequestInit => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  return {
    base,
    audioUrl: (path: string) => base + path,
    health: () => call<Health>('/api/health', {}, 5_000),
    topics: () => call<Persona[]>('/api/topics'),
    newSession: (topic: string | null) => call<Session>('/api/sessions', json({ topic })),
    open: (id: number) => call<Turn>(`/api/sessions/${id}/open`, { method: 'POST' }, TURN),
    sendText: (id: number, text: string) => call<Turn>(`/api/sessions/${id}/turns/text`, json({ text }), TURN),
    /** `wav` is the recording as a WAV file. */
    sendAudio: (id: number, wav: Blob) => {
      const form = new FormData();
      form.append('audio', wav, 'turn.wav');
      return call<Turn>(`/api/sessions/${id}/turns`, { method: 'POST', body: form }, TURN);
    },
    end: (id: number) => call<Transcript>(`/api/sessions/${id}/end`, { method: 'POST' }),
    sessions: () => call<Session[]>('/api/sessions'),
    session: (id: number) => call<Transcript>(`/api/sessions/${id}`),
    speak: (text: string, topic: string) => call<{ audio_url: string }>('/api/speak', json({ text, topic }), 60_000),
  };
}

export type Api = ReturnType<typeof makeApi>;
