// What the conversation needs from the phone: a mic and a speaker.
// The website fills these in with browser code (src/web). A future iPhone app would fill them in
// with native code and reuse everything in src/core unchanged.

export type MicProblem = 'denied' | 'insecure' | 'unsupported' | 'no-mic' | 'cancelled' | 'failed';

export class MicError extends Error {
  constructor(
    public problem: MicProblem,
    detail?: string,
  ) {
    super(detail ?? problem);
  }
}

export interface Mic {
  /** Starts recording. Resolves once sound is really being captured (after any permission prompt). Throws MicError. */
  start(): Promise<void>;
  /** Stops and returns the recording as a WAV file, or null if nothing was captured. */
  stop(): Promise<Blob | null>;
  /** Stops and throws the recording away. Safe to call any time. */
  cancel(): void;
}

export interface Speaker {
  /** Plays a clip, cutting off whatever was playing. False if the phone blocked it until the next tap. */
  play(url: string): Promise<boolean>;
  stop(): void;
  /** The clip playing right now, or null. */
  readonly playingUrl: string | null;
  /** Called whenever playingUrl changes. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}
