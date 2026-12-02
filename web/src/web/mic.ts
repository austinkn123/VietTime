// Recording in the browser.
//
// Under the hood: Safari's MediaRecorder records the mic as a compressed audio file (AAC in an .mp4 on the
// iPhone, Opus in a .webm on desktop Chrome). The server reads plain WAV files and has no converter for those,
// so after you let go the browser decodes the recording back to raw sound, at 16 kHz (what the ears model
// uses), and wraps it as a WAV file. That's what gets uploaded.
//
// The mic is only on while the button is held: it's opened on press and fully released on let-go, so the
// iPhone's orange mic dot goes away and replies play at normal volume.

import { MicError, type Mic } from '../core/devices';

const TARGET_RATE = 16_000;

export class BrowserMic implements Mic {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private generation = 0; // bumps on cancel, so a start that finishes late knows it's no longer wanted

  async start(): Promise<void> {
    this.cancel();
    const gen = this.generation;
    if (!window.isSecureContext) throw new MicError('insecure');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new MicError('unsupported');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') throw new MicError('denied');
      if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new MicError('no-mic');
      throw new MicError('failed', e instanceof Error ? e.message : String(e));
    }
    if (gen !== this.generation) {
      stopTracks(stream);
      throw new MicError('cancelled');
    }

    const recorder = new MediaRecorder(stream);
    this.stream = stream;
    this.recorder = recorder;
    this.chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) this.chunks.push(e.data);
    };
    await new Promise<void>((resolve, reject) => {
      recorder.onstart = () => resolve();
      recorder.onerror = (e) => reject(new MicError('failed', String((e as Event & { error?: Error }).error ?? 'recorder error')));
      recorder.start();
    });
    if (gen !== this.generation) throw new MicError('cancelled');
  }

  async stop(): Promise<Blob | null> {
    const recorder = this.recorder;
    if (!recorder) return null;
    if (recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.stop();
      });
    }
    const recording = new Blob(this.chunks, { type: recorder.mimeType || this.chunks[0]?.type || '' });
    this.release();
    if (!recording.size) return null;
    return toWav(recording);
  }

  cancel(): void {
    this.generation += 1;
    const recorder = this.recorder;
    if (recorder && recorder.state !== 'inactive') {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {}
    }
    this.release();
  }

  private release() {
    if (this.stream) stopTracks(this.stream);
    this.stream = null;
    this.recorder = null;
    this.chunks = [];
  }
}

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

/** Turns a compressed recording into a 16 kHz mono WAV file. */
export async function toWav(recording: Blob): Promise<Blob> {
  const bytes = await recording.arrayBuffer();
  const audio = await decoder().decodeAudioData(bytes);
  return encodeWav(mono(audio), audio.sampleRate);
}

/** Decoding into a 16 kHz context also converts to 16 kHz. If the browser won't make one, any rate works: the server converts. */
function decoder(): BaseAudioContext {
  try {
    return new OfflineAudioContext(1, 1, TARGET_RATE);
  } catch {
    return new OfflineAudioContext(1, 1, 44_100);
  }
}

function mono(audio: AudioBuffer): Float32Array {
  if (audio.numberOfChannels === 1) return audio.getChannelData(0);
  const out = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < data.length; i++) out[i] += data[i] / audio.numberOfChannels;
  }
  return out;
}

/** 16-bit PCM WAV: a 44-byte header followed by the samples. */
export function encodeWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true); // size of this part
  view.setUint16(20, 1, true); // plain PCM
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); // bytes per second
  view.setUint16(32, 2, true); // bytes per sample
  view.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}
