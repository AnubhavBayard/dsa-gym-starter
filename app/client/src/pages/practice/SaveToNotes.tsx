// "Save to notes": a popover from the top bar that puts the open problem under a note topic's Questions branch
// (POST /api/notes/<topic>/question; the server creates the topic with its starter branches when it is new).
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { Button, Popover, Skeleton, toast, topicName } from '../../ui';
import { BookmarkPlus, CircleAlert, FileText, Plus } from '../../ui/icons';

const NOTE_TOPIC = /^[a-z0-9]+(-[a-z0-9]+)*$/; // = NOTE_TOPIC in shared/notes.ts (that module needs node)
const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function SavePanel({ id, title, topics: own, close }: { id: string; title: string; topics: string[]; close(): void }) {
  const [topics, setTopics] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    api<{ topics: string[] }>('GET', 'notes').then((d) => setTopics(d.topics), (e) => setError(`Could not read the notes: ${e.message}`));
  }, []);
  const save = async (topic: string) => {
    setBusy(topic);
    setError('');
    try {
      const r = await api<{ added: boolean }>('POST', `notes/${topic}/question`, { problem: id });
      close();
      toast({
        tone: 'ok',
        message: r.added ? <><b>{title}</b> saved to {topicName(topic)} · Questions</> : <><b>{title}</b> is already in {topicName(topic)}</>,
        action: { label: 'Open notes', icon: FileText, run: () => { location.hash = '#/notes'; } },
      });
    } catch (e: any) {
      // the reason only (a node error code or the server's first clause), never a path from the gym folder
      setError(`Could not save: ${String(e.message).split(/[:,]/)[0].slice(0, 60)}`);
    } finally {
      setBusy('');
    }
  };
  const fresh = slug(name);
  const invalid = name.trim() !== '' && !NOTE_TOPIC.test(fresh);
  // the problem's own topics first, even without a note file yet (the server creates it), then the rest as the server lists them
  const mine = own.filter((t) => NOTE_TOPIC.test(t));
  const list = topics ? [...mine, ...topics.filter((t) => !mine.includes(t))] : error ? mine : null; // a failed read still offers his own topics
  return (
    <div className="save-notes">
      <div className="popover-head"><BookmarkPlus aria-hidden="true" /><b>Save to notes</b></div>
      {!list ? <Skeleton widths={[70, 55]} /> : list.length > 0 && (
        <div className="menu" role="list" aria-label="Note topics">
          {list.map((t) => (
            <button key={t} type="button" className="menu-item" data-topic={t} disabled={!!busy} aria-busy={busy === t || undefined} onClick={() => void save(t)}>
              <FileText aria-hidden="true" /><span>{topicName(t)}</span><span className="menu-note">Questions</span>
            </button>
          ))}
        </div>
      )}
      <form className="field-stack" onSubmit={(e) => { e.preventDefault(); if (fresh && !invalid) void save(fresh); }}>
        <label className="field-label" htmlFor="save-new-topic">New topic</label>
        <div className="save-new">
          <input id="save-new-topic" className={`field ${invalid ? 'is-error' : ''}`} value={name} onChange={(e) => setName(e.target.value)}
            placeholder="Topic name" maxLength={60} autoComplete="off" spellCheck={false} data-autofocus />
          <Button type="submit" icon={Plus} disabled={!fresh || invalid || !!busy} busy={!!busy && busy === fresh}>Save</Button>
        </div>
        {fresh && !invalid && <span className="field-hint">notes/{fresh}.md</span>}
      </form>
      {error && <p className="field-error" role="alert"><CircleAlert aria-hidden="true" />{error}</p>}
    </div>
  );
}

export function SaveToNotes({ id, title, topics }: { id: string; title: string; topics: string[] }) {
  return (
    <Popover label="Save" icon={BookmarkPlus} align="end" tip="Save to notes" panelLabel="Save to notes" className="save-pop">
      {(close) => <SavePanel id={id} title={title} topics={topics} close={close} />}
    </Popover>
  );
}
