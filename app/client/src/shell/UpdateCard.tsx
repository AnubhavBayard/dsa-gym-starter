// A newer release of DSA Gym on GitHub (shared/updates.ts): a card at the bottom right of the view with the version, its
// notes, Install and Later. Later hides that version for good; a newer one shows again. Install updates the app folder
// and the card shows each step; the server restarts on the new build by itself (or at once with Restart now).
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Button, IconButton, Markdown } from '../ui';
import { CircleAlert, CircleCheck, Download, RotateCw, X } from '../ui/icons';
import { useStored } from '../util';
import './update.css';

/** Settings' "Check for updates" sends this with the server's answer: the card shows a newer release even if Later hid it. */
export const UPDATE_CHECKED = 'gym:update-checked';

export interface UpdateState {
  current: string;
  latest: { version: string; tag: string; notes: string; url: string } | null;
  install: { running: boolean; step: string; lines: string[]; done?: 'ok' | 'failed' | 'refused'; message?: string };
}

export function UpdateCard() {
  const [s, setS] = useState<UpdateState | null>(null);
  const [later, setLater] = useStored('update.later', '', (v) => typeof v === 'string');
  const running = !!s?.install.running;

  useEffect(() => {
    const look = () => void api<UpdateState>('GET', 'update').then(setS, () => {});
    look();
    const t = setInterval(look, running ? 700 : 30 * 60 * 1000); // fast only while an install runs
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => {
    const asked = (e: Event) => { setLater(''); setS((e as CustomEvent<UpdateState>).detail); };
    addEventListener(UPDATE_CHECKED, asked);
    return () => removeEventListener(UPDATE_CHECKED, asked);
  }, [setLater]);

  const rel = s?.latest;
  if (!s || !rel || (later === rel.version && !running && !s.install.done)) return null;
  const { install } = s;
  const start = () => void api<UpdateState>('POST', 'update/install').then(setS, (e) => setS({ ...s, install: { running: false, step: '', lines: [], done: 'failed', message: e.message } }));

  return (
    <section className="popover upd-card" role="dialog" aria-label={`DSA Gym ${rel.version} is out`} data-update={rel.version}>
      <div className="popover-head">
        <Download aria-hidden="true" />
        <b>DSA Gym {rel.version} is out</b>
        <span className="upd-from">you have {s.current}</span>
        {!running && install.done !== 'ok' && <IconButton icon={X} size="sm" label="Later" onClick={() => setLater(rel.version)} />}
      </div>
      {!install.done && !running && rel.notes && <Markdown className="upd-notes" text={rel.notes} />}
      {running && <p className="upd-step" aria-live="polite"><RotateCw className="spin" aria-hidden="true" />{install.step}…</p>}
      {install.done === 'ok' && <p className="upd-step is-ok" role="status"><CircleCheck aria-hidden="true" />Installed. {install.message}</p>}
      {(install.done === 'failed' || install.done === 'refused') && <p className="upd-step is-bad" role="alert"><CircleAlert aria-hidden="true" />{install.message}</p>}
      {(running || install.done === 'failed') && install.lines.length > 0 && <pre className="upd-log">{install.lines.slice(-6).join('\n')}</pre>}
      <div className="popover-foot">
        {install.done === 'ok' ? (
          <Button variant="primary" icon={RotateCw} onClick={() => void api('POST', 'restart')}>Restart now</Button>
        ) : (
          <>
            <Button variant="ghost" disabled={running} onClick={() => setLater(rel.version)}>Later</Button>
            <Button variant="primary" icon={Download} busy={running} disabled={running} onClick={start}>{install.done ? 'Try again' : 'Install'}</Button>
          </>
        )}
      </div>
    </section>
  );
}
