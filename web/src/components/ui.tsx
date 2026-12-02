import type { ReactNode } from 'react';

import type { ExplainIn } from '../web/settings';

export function TopBar({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="topbar">
      <div className="topbar-side">
        {onBack && (
          <button className="link" onClick={onBack}>
            ‹ Back
          </button>
        )}
      </div>
      <h1 className="topbar-title">{title}</h1>
      <div className="topbar-side right">{right}</div>
    </header>
  );
}

export function Button({
  title,
  onClick,
  kind = 'primary',
  disabled,
  busy,
  grow,
}: {
  title: string;
  onClick: () => void;
  kind?: 'primary' | 'secondary';
  disabled?: boolean;
  busy?: boolean;
  grow?: boolean;
}) {
  return (
    <button className={`btn btn-${kind}${grow ? ' grow' : ''}`} onClick={onClick} disabled={disabled || busy}>
      {busy ? <Spinner /> : title}
    </button>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      {children}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="section">{children}</h2>;
}

export function Spinner({ big }: { big?: boolean }) {
  return <span className={`spinner${big ? ' big' : ''}`} aria-label="Loading" />;
}

export function Loading() {
  return (
    <div className="center-pad">
      <Spinner big />
    </div>
  );
}

/** A small round play button; shows a spinner while the audio is being made. */
export function PlayButton({ onClick, playing, busy, label }: { onClick: () => void; playing?: boolean; busy?: boolean; label: string }) {
  return (
    <button className={`play${playing ? ' on' : ''}`} onClick={onClick} aria-label={label}>
      {busy ? <Spinner /> : playing ? '■' : '▶'}
    </button>
  );
}

const EXPLAIN_OPTIONS: { value: ExplainIn; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'en', label: 'English' },
  { value: 'vi', label: 'Tiếng Việt' },
];

export function ExplainToggle({ value, onChange }: { value: ExplainIn; onChange: (v: ExplainIn) => void }) {
  return (
    <div className="segments" role="radiogroup">
      {EXPLAIN_OPTIONS.map((o) => (
        <button key={o.value} role="radio" aria-checked={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function formatDate(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
