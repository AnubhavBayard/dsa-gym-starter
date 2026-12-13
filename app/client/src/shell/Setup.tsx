// First run (once per gym) and the "Profile and agent" dialog in Settings: a name, a handle for each outside platform
// (blank = not linked), the agent that runs in the coach dock, an optional OpenRouter key, and the phone app's link as a
// QR code. Saving goes to POST /api/setup (shared/setup.ts). The key is sent once and never comes back: only its last four.
import { useEffect, useMemo, useState } from 'react';
import { encode } from 'uqr';
import { api } from '../api';
import { Button, Chip, IconButton, PlatformIcon, toast } from '../ui';
import { Check, CircleAlert, CircleCheck, Copy, Dumbbell, Lock, Trash2 } from '../ui/icons';
import './setup.css';

export interface SetupInfo {
  done: boolean; name: string; agent: string; agentCommand: string;
  platforms: { id: string; name: string; handle: string }[];
  agents: { id: string; name: string; installed: boolean | null; install: string | null }[];
  openrouter: { set: boolean; hint: string }; openrouterModel: string;
  phoneUrl: string | null;
}

/** A QR code of `text`, drawn as one SVG path (uqr's matrix, quiet zone included). */
function Qr({ text }: { text: string }) {
  const { size, d } = useMemo(() => {
    const q = encode(text, { ecc: 'M', border: 2 });
    let d = '';
    q.data.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; }));
    return { size: q.size, d };
  }, [text]);
  return (
    <svg className="setup-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR code: ${text}`} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" /><path d={d} fill="#000" />
    </svg>
  );
}

/** The phone app: scan with the phone, download the .apk, install it. */
function PhoneApp({ url }: { url: string }) {
  return (
    <section className="setup-group setup-phone" aria-labelledby="setup-phone-title" data-section="phone">
      <h2 id="setup-phone-title" className="field-label">Phone app <span className="setup-soft">Android, optional: an alarm before each contest.</span></h2>
      <div className="setup-phone-row">
        <Qr text={url} />
        <ol className="setup-steps">
          <li>Scan this with the phone's camera, or open <a href={url} target="_blank" rel="noreferrer">the release page</a> on it.</li>
          <li>Under Assets, tap the <code>.apk</code> file, then open the download.</li>
          <li>Allow the browser to install apps, tap Install, and allow notifications in the app.</li>
        </ol>
      </div>
    </section>
  );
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
  const [orKey, setOrKey] = useState('');
  const [orRemove, setOrRemove] = useState(false);
  const [orModel, setOrModel] = useState(info.openrouterModel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    api<SetupInfo>('POST', 'setup', { name, platforms: handles, agent, agentCommand: command, openrouterKey: orKey, openrouterRemove: orRemove, openrouterModel: orModel }).then(
      (saved) => { setBusy(false); setOrKey(''); setOrRemove(false); onSaved(saved); },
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

      <fieldset className="setup-group" data-section="openrouter">
        <legend className="field-label">OpenRouter <span className="setup-soft">Optional. Claude Code and Codex then run on OpenRouter, billed to this key.</span></legend>
        {info.openrouter.set && !orRemove ? (
          <div className="setup-key-saved">
            <Lock aria-hidden="true" /><span>Key saved, ends in <code>{info.openrouter.hint}</code>. Paste a new one below to replace it.</span>
            <IconButton icon={Trash2} label="Remove the key" size="sm" data-action="openrouter-remove" onClick={() => { setOrRemove(true); setOrKey(''); }} />
          </div>
        ) : orRemove ? (
          <div className="setup-key-saved"><span>The key will be deleted when you save.</span><Button onClick={() => setOrRemove(false)}>Keep it</Button></div>
        ) : null}
        {!orRemove && (
          <input className="field" type="password" name="openrouter-key" value={orKey} placeholder={info.openrouter.set ? 'New key (optional)' : 'sk-or-… (optional)'}
            autoComplete="off" spellCheck={false} aria-label="OpenRouter API key" onChange={(e) => setOrKey(e.target.value)} />
        )}
        <input className="field" name="openrouter-model" value={orModel} maxLength={110} spellCheck={false} autoComplete="off" aria-label="OpenRouter model"
          placeholder="Model, blank for the default (e.g. ~anthropic/claude-sonnet-latest)" onChange={(e) => setOrModel(e.target.value)} />
        <span className="setup-soft setup-note">
          Get a key at <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">openrouter.ai/settings/keys</a>. It is kept in a file only
          your user can read, outside the gym folder, and is never shown again. Gemini CLI cannot use it.
        </span>
      </fieldset>

      {info.phoneUrl && <PhoneApp url={info.phoneUrl} />}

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
