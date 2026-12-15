// A newer DSA Gym on GitHub (the laptop app's releases, tags vX.Y.Z) with an .apk (iPhone: an .ipa) attached: a card with
// Install and Later. On an iPhone, which installs no app from a link, the button opens the release page.
// Install is a plain link to the .apk: Capacitor opens a link off the app in the system browser, Android downloads it and
// one tap installs it over this app (the same signing key). Checked when the app opens and when it comes back after a day.
// In a browser (vite dev, test/ui/check-phone.js) GitHub is never asked: localStorage 'phone.release' stands in for its answer.
import { Capacitor } from '@capacitor/core';
import { Download, X } from 'lucide-react';
import { useEffect, useState } from 'react';

declare const __APP_VERSION__: string; // versionName in android/app/build.gradle (vite.config.mts)
declare const __REPO__: string; // "owner/name" from the laptop app's package.json repository

interface Rel { version: string; url: string; notes: string }
const IOS = Capacitor.getPlatform() === 'ios';
const DAY = 86400000;

/** -1, 0 or 1, part by part as numbers (shared/updates.ts compareVersions on the laptop). */
export function compareVersions(a: string, b: string): number {
  const p = (v: string) => v.replace(/^v/, '').split('.').slice(0, 3).map((n) => parseInt(n, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0) ? -1 : 1;
  return 0;
}

function parse(j: any): Rel | null {
  const tag = String(j?.tag_name ?? '');
  const file = (j?.assets ?? []).find((a: any) => (IOS ? /\.ipa$/i : /\.apk$/i).test(a?.name ?? '') && /^https:\/\//.test(a?.browser_download_url ?? ''));
  return /^v\d+\.\d+\.\d+$/.test(tag) && file ? { version: tag.slice(1), url: IOS ? `https://github.com/${__REPO__}/releases/tag/${tag}` : file.browser_download_url, notes: String(j.body ?? '').slice(0, 600) } : null;
}

async function latest(): Promise<Rel | null> {
  if (!Capacitor.isNativePlatform()) return parse(JSON.parse(localStorage.getItem('phone.release') ?? 'null'));
  if (!__REPO__) return null;
  const r = await fetch(`https://api.github.com/repos/${__REPO__}/releases/latest`, { headers: { accept: 'application/vnd.github+json' } });
  return r.ok ? parse(await r.json()) : null; // 404: no release yet; 403: rate limited
}

export function UpdateCard() {
  const [rel, setRel] = useState<Rel | null>(null);
  const [later, setLater] = useState(() => localStorage.getItem('phone.updateLater') ?? '');

  useEffect(() => {
    let at = 0;
    const look = () => {
      if (Date.now() - at < DAY) return;
      at = Date.now();
      latest().then(setRel, () => {}); // offline: quiet, asked again next time
    };
    look();
    const back = () => { if (document.visibilityState === 'visible') look(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  if (!rel || compareVersions(rel.version, __APP_VERSION__) <= 0 || later === rel.version) return null;
  const hide = () => { localStorage.setItem('phone.updateLater', rel.version); setLater(rel.version); };
  const notes = rel.notes.split('\n').map((l) => l.replace(/^\s*[-*]\s*/, '').trim()).filter(Boolean).slice(0, 3);
  return (
    <section className="ph-update" aria-label={`DSA Gym ${rel.version} is out`} data-update={rel.version}>
      <div className="ph-update-head">
        <Download aria-hidden="true" />
        <b>DSA Gym {rel.version} is out</b>
        <button type="button" className="ph-icon" aria-label="Later" onClick={hide}><X aria-hidden="true" /></button>
      </div>
      <small>You have {__APP_VERSION__}.</small>
      {notes.length > 0 && <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      <div className="ph-update-foot">
        <button type="button" className="ph-btn" onClick={hide}>Later</button>
        <a className="ph-btn ph-btn-primary" href={rel.url}>{IOS ? 'Get it' : 'Install'}</a>
      </div>
    </section>
  );
}
