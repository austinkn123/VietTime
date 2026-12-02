// Playing replies in the browser.
//
// Under the hood: iPhone Safari won't let a page start sound on its own (no surprise autoplay). Sound may only
// start during a tap, or on an audio player that already played during a tap. Replies arrive seconds after
// you let go of the button, which no longer counts as "during a tap". So the site keeps a single audio player
// and, on your first tap anywhere, plays a tiny silent clip through it. From then on Safari treats that player
// as allowed, and every reply plays through it automatically.
//
// It's a regular <audio> player on purpose: those play even with the iPhone's silent switch on, unlike the
// lower-level Web Audio API.

import type { Speaker } from '../core/devices';

const SILENCE =
  'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

// Events that count as a tap for Safari's sound rule (a finger touching down doesn't; lifting it does).
const TAP_EVENTS = ['touchend', 'pointerup', 'click', 'keydown'] as const;

export class BrowserSpeaker implements Speaker {
  private el = new Audio();
  private unlocked = false;
  private current: string | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    this.el.preload = 'auto';
    this.el.addEventListener('ended', () => this.set(null));
    this.el.addEventListener('error', () => this.set(null));
    const unlock = () => this.unlock();
    for (const type of TAP_EVENTS) document.addEventListener(type, unlock, { capture: true, passive: true });
  }

  get playingUrl() {
    return this.current;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Runs on every tap until it works once. */
  private unlock() {
    if (this.unlocked || this.current) return;
    this.el.src = SILENCE;
    this.el.play().then(
      () => {
        this.unlocked = true;
      },
      () => {},
    );
  }

  async play(url: string): Promise<boolean> {
    this.el.pause();
    this.el.src = url;
    this.set(url);
    try {
      await this.el.play();
      this.unlocked = true;
      return true;
    } catch (e) {
      if (this.current === url) this.set(null);
      // NotAllowedError: Safari blocked it until the next tap. Anything else (cut off by another clip, stopped) isn't a block.
      return !(e instanceof DOMException && e.name === 'NotAllowedError');
    }
  }

  stop() {
    this.el.pause();
    this.set(null);
  }

  private set(url: string | null) {
    if (this.current === url) return;
    this.current = url;
    for (const l of this.listeners) l();
  }
}
