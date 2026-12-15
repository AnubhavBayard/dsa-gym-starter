// In-app dialogs with a promise API, so no browser dialog (alert, confirm, prompt) is ever needed.
//   if (await confirmDialog({ title, body, confirmLabel, danger })) ...
//   const name = await promptDialog({ title, label, placeholder, initial, validate, hint }); // string, or null on cancel
//   const v = await openDialog<T>({ title, render: (close) => <form>…<div className="dialog-foot">…</div></form> }); // close(value); Esc gives null
// Built on <dialog>.showModal(): the rest of the page is inert while it is open, Esc or the × in the head cancels,
// Enter confirms, Tab stays inside the dialog, and focus returns to the element that was focused when the dialog was asked for.
// A danger confirm starts with focus on Cancel, so a reflex Enter never deletes anything.
import type React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button, IconButton } from './Button';
import { CircleAlert, type LucideIcon, Trash2, X } from './icons';

export interface ConfirmOptions { title: string; body?: React.ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean; icon?: LucideIcon }
export interface PromptOptions {
  title: string; label: string; body?: React.ReactNode; placeholder?: string; initial?: string; confirmLabel?: string; icon?: LucideIcon;
  /** A line under the field (e.g. the file it will create). */
  hint?: React.ReactNode;
  /** Returns an error message to show, or null when the value is fine. */
  validate?: (value: string) => string | null;
}
type Request = { id: number; opener: Element | null } & (
  | { kind: 'confirm'; opts: ConfirmOptions; resolve: (ok: boolean) => void }
  | { kind: 'prompt'; opts: PromptOptions; resolve: (value: string | null) => void }
  | { kind: 'custom'; opts: CustomOptions<unknown>; resolve: (value: unknown) => void }
);
/** Any content: `render` gets `close(value)`; Esc or a close any other way resolves null. Give the first field `data-autofocus`. */
export interface CustomOptions<T> { title: string; icon?: LucideIcon; render: (close: (value: T | null) => void) => React.ReactNode }

const queue: Request[] = [];
let wake: (() => void) | null = null;
let nextId = 1;
const ask = (r: Omit<Request, 'id' | 'opener'>) => {
  queue.push({ ...r, id: nextId++, opener: document.activeElement } as Request);
  wake?.();
};

export const confirmDialog = (opts: ConfirmOptions) => new Promise<boolean>((resolve) => ask({ kind: 'confirm', opts, resolve }));
export const promptDialog = (opts: PromptOptions) => new Promise<string | null>((resolve) => ask({ kind: 'prompt', opts, resolve }));
export const openDialog = <T,>(opts: CustomOptions<T>) =>
  new Promise<T | null>((resolve) => ask({ kind: 'custom', opts: opts as CustomOptions<unknown>, resolve: resolve as (v: unknown) => void }));

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])';

/** Mount once near the root. Shows queued dialogs one at a time. */
export function DialogHost() {
  const [, setTick] = useState(0);
  useEffect(() => {
    wake = () => setTick((t) => t + 1);
    if (queue.length) wake();
    return () => { wake = null; };
  }, []);
  const req = queue[0];
  return req ? <DialogView key={req.id} req={req} onDone={() => { queue.shift(); setTick((t) => t + 1); }} /> : null;
}

function DialogView({ req, onDone }: { req: Request; onDone(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const done = useRef(false);
  const titleId = useId();
  const errId = useId();
  const [value, setValue] = useState(req.kind === 'prompt' ? req.opts.initial ?? '' : '');
  const [error, setError] = useState('');

  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    // the input (prompt), the confirm button (confirm) or Cancel (danger confirm) starts with focus
    // never the × itself: a dialog with no field starts on its first real control, as before the × was there
    (d.querySelector<HTMLElement>('[data-autofocus]') ?? d.querySelector<HTMLElement>(`:is(${FOCUSABLE}):not(.dialog-x)`))?.focus();
  }, []);

  const finish = (result: unknown) => {
    if (done.current) return;
    done.current = true;
    ref.current?.close();
    (req.resolve as (v: typeof result) => void)(result);
    if (req.opener instanceof HTMLElement && req.opener.isConnected) req.opener.focus();
    onDone();
  };
  const cancel = () => finish(req.kind === 'confirm' ? false : null);
  // showModal() makes the page inert but lets Tab reach the browser itself: wrap it from last to first and back
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const all = [...ref.current!.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.checkVisibility());
    const edge = e.shiftKey ? all[0] : all[all.length - 1];
    if (all.length && (document.activeElement === edge || !ref.current!.contains(document.activeElement))) {
      e.preventDefault();
      (e.shiftKey ? all[all.length - 1] : all[0]).focus();
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (req.kind === 'confirm') return finish(true);
    if (req.kind !== 'prompt') return;
    const err = req.opts.validate?.(value) ?? null;
    if (err) return setError(err);
    finish(value);
  };
  const danger = req.kind === 'confirm' && !!req.opts.danger;
  const Icon = req.opts.icon ?? (danger ? Trash2 : null);
  // the × sits beside the title, not in it: inside the h2 its label would join the dialog's name
  const head = (
    <div className="dialog-top">
      <h2 className="dialog-head" id={titleId}>{Icon && <Icon aria-hidden="true" />}<b>{req.opts.title}</b></h2>
      <IconButton icon={X} label="Close" kbd="Esc" size="sm" className="dialog-x" onClick={cancel} />
    </div>
  );

  return (
    <dialog ref={ref} className="dialog" aria-labelledby={titleId} onKeyDown={trap}
      onCancel={(e) => { e.preventDefault(); cancel(); }}
      onClose={cancel /* closed some other way: treat as cancel; finish() ignores repeats */}>
      {req.kind === 'custom' ? (
        <div className="dialog-in">{head}{req.opts.render(finish)}</div>
      ) : (
        <form className="dialog-in" onSubmit={submit} noValidate>
          {head}
          {req.opts.body && <div className="dialog-text">{req.opts.body}</div>}
          {req.kind === 'prompt' && (
            <label className="field-stack">
              <span className="field-label">{req.opts.label}</span>
              <input data-autofocus className={`field ${error ? 'is-error' : ''}`} value={value} placeholder={req.opts.placeholder} spellCheck={false}
                aria-invalid={!!error} aria-describedby={error ? errId : undefined}
                onChange={(e) => { setValue(e.target.value); setError(''); }} />
              {error && <span className="field-error" id={errId} role="alert"><CircleAlert aria-hidden="true" />{error}</span>}
            </label>
          )}
          {req.kind === 'prompt' && req.opts.hint && <div className="hint-line">{req.opts.hint}</div>}
          <div className="dialog-foot">
            <Button variant="ghost" kbd="Esc" onClick={cancel} data-autofocus={danger ? '' : undefined}>
              {(req.kind === 'confirm' && req.opts.cancelLabel) || 'Cancel'}
            </Button>
            <Button type="submit" variant={danger ? 'danger' : 'primary'} kbd="Enter" data-autofocus={req.kind === 'confirm' && !danger ? '' : undefined}>
              {req.opts.confirmLabel ?? 'OK'}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
