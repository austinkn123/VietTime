import { PlayButton } from './ui';

export function LearnerBubble({ text, typed, fake }: { text: string; typed?: boolean; fake?: boolean }) {
  return (
    <div className="bubble learner">
      <div className="who">{typed ? 'You (typed)' : 'You (what it heard)'}</div>
      <div className="said">{text}</div>
      {fake && !typed ? <div className="note">Practice mode: a canned sentence, not what you said.</div> : null}
    </div>
  );
}

export function TutorBubble({
  name,
  text,
  playing,
  onPlay,
  note,
}: {
  name: string;
  text: string;
  playing?: boolean;
  onPlay?: () => void;
  note?: string | null;
}) {
  return (
    <div className="bubble tutor">
      <div className="row">
        <div className="grow">
          <div className="who">{name}</div>
          <div className="said">{text}</div>
          {note ? <div className="note">{note}</div> : null}
        </div>
        {onPlay ? <PlayButton label={playing ? 'Stop' : 'Play again'} playing={playing} onClick={onPlay} /> : null}
      </div>
    </div>
  );
}

export function ThinkingBubble({ name }: { name: string }) {
  return (
    <div className="bubble tutor thinking">
      <div className="who">{name}</div>
      <div className="said">…</div>
    </div>
  );
}
