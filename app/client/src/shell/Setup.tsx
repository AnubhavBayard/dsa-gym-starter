// First run (once per gym) and the "Profile and agent" dialog in Settings: a name, a handle for each outside platform
// (blank = not linked) and the agent that runs in the coach dock. Saving goes to POST /api/setup (shared/setup.ts).
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Button, Chip, IconButton, PlatformIcon, toast } from '../ui';
import { Check, CircleAlert, CircleCheck, Copy, Dumbbell } from '../ui/icons';
import './setup.css';

export interface SetupInfo {
  done: boolean; name: string; agent: string; agentCommand: string;
  platforms: { id: string; name: string; handle: string }[];
  agents: { id: string; name: string; installed: boolean | null; install: string | null }[];
}

function Copyable({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="setup-cmd">
      <code>{text}</code>
      <IconButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy the command'} size="sm" onClick={() => {
        void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {});
      }} />
    </span>
  );
}

/** The form. `first`: the first-run screen (a start button); otherwise the Settings dialog (save and cancel). */
export function SetupForm({ info, first, onSaved, onCancel }: { info: SetupInfo; first?: boolean; onSaved(info: SetupInfo): void; onCancel?(): void }) {
  const [name, setName] = useState(info.name);
  const [handles, setHandles] = useState(() => Object.fromEntries(info.platforms.map((p) => [p.id, p.handle])));
  const [agent, setAgent] = useState(info.agent);
  const [command, setCommand] = useState(info.agentCommand);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    api<SetupInfo>('POST', 'setup', { name, platforms: handles, agent, agentCommand: command }).then(
      (saved) => { setBusy(false); onSaved(saved); },
      (err) => { setBusy(false); setError(err.message); },
    );
  };
  return (
    <form className="setup-form" onSubmit={save} noValidate>
      <label className="field-stack">
        <span className="field-label">Your name</span>
        <input className="field" name="name" value={name} maxLength={60} placeholder="Optional" autoComplete="off" data-autofocus onChange={(e) => setName(e.target.value)} />
      </label>

      <fieldset className="setup-group">
        <legend className="field-label">Your handles <span className="setup-soft">Leave a site blank to skip it.</span></legend>
        {info.platforms.map((p) => (
          <label key={p.id} className="setup-handle">
            <span className="setup-site"><PlatformIcon id={p.id} />{p.name}</span>
            <input className="field" name={`handle-${p.id}`} value={handles[p.id] ?? ''} maxLength={64} spellCheck={false} autoComplete="off" aria-label={`${p.name} handle`}
              onChange={(e) => setHandles((h) => ({ ...h, [p.id]: e.target.value }))} />
          </label>
        ))}
      </fieldset>

      <fieldset className="setup-group" role="radiogroup">
        <legend className="field-label">Coach agent <span className="setup-soft">Runs in the dock beside your code.</span></legend>
        {info.agents.map((a) => (
          <label key={a.id} className={`setup-agent${agent === a.id ? ' is-on' : ''}`}>
            <input type="radio" name="agent" value={a.id} checked={agent === a.id} onChange={() => setAgent(a.id)} />
            <span className="setup-agent-name">{a.name}</span>
            {a.installed === true && <Chip icon={CircleCheck} className="setup-ok" data-state="installed">Installed</Chip>}
            {a.installed === false && <Chip icon={CircleAlert} data-state="missing">Not installed</Chip>}
            {a.installed === false && a.install && <Copyable text={a.install} />}
            {a.id === 'other' && agent === 'other' && (
              <input className="field setup-other" name="agent-command" value={command} placeholder="Command, for example: aider --model gpt-4o" spellCheck={false} autoComplete="off"
                aria-label="Agent command" onChange={(e) => setCommand(e.target.value)} />
            )}
          </label>
        ))}
      </fieldset>

      {error && <span className="field-error" role="alert"><CircleAlert aria-hidden="true" />{error}</span>}
      <div className="dialog-foot">
        {onCancel && <Button onClick={onCancel}>Cancel</Button>}
        <Button type="submit" variant="primary" busy={busy} data-action="setup-save">{first ? 'Start' : 'Save'}</Button>
      </div>
    </form>
  );
}

/** The first-run screen: shown instead of the app until the answers are saved. */
export function Setup({ info, onDone }: { info: SetupInfo; onDone(): void }) {
  return (
    <div className="setup" data-view="setup">
      <section className="setup-panel" aria-labelledby="setup-title">
        <h1 id="setup-title" className="setup-title"><Dumbbell aria-hidden="true" />Set up DSA Gym</h1>
        <SetupForm info={info} first onSaved={() => { toast({ tone: 'ok', message: 'Saved. The coach is starting.' }); onDone(); }} />
      </section>
    </div>
  );
}

export function SetupGate({ onDone }: { onDone(): void }) {
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<SetupInfo>('GET', 'setup').then(setInfo, (e) => setError(e.message)); }, []);
  if (error) return <div className="fatal">Cannot load the setup: {error}</div>;
  return info ? <Setup info={info} onDone={onDone} /> : null;
}
