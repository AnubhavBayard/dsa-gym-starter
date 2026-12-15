// Two browser extensions worth having beside the gym, in Settings (and at the end of the first run): a row each with
// its purpose, "Add to browser" links and the setup steps folded. Links are plain <a href>: shell/desktop.ts opens
// them in the default browser, as it does every outside link.
import type React from 'react';
import { PlatformIcon, Switch } from '../ui';
import { ChevronDown, CircleAlert, CircleCheck, ExternalLink, Puzzle } from '../ui/icons';

/** The receiver's live state for Competitive Companion (another part of the app fills it in; absent: nothing is shown). */
export interface CompanionStatus { port: number; listening: boolean; off?: boolean; error?: string; last?: { name: string; at: string } }

interface Ext {
  id: string; name: string; by?: string; purpose: string; icon: React.ReactNode;
  links: { label: string; href: string }[]; steps: string[];
}

const EXTENSIONS: Ext[] = [
  {
    id: 'competitive-companion', name: 'Competitive Companion', by: 'jmerle', icon: <Puzzle aria-hidden="true" />,
    purpose: 'Sends a problem page’s name, limits and sample tests to the gym.',
    links: [
      { label: 'Chrome or Brave', href: 'https://chromewebstore.google.com/detail/competitive-companion/cjnmckjndlpiamhfimnnjmnckgghkjbl' },
      { label: 'Firefox', href: 'https://addons.mozilla.org/en-US/firefox/addon/competitive-companion/' },
      { label: 'Source', href: 'https://github.com/jmerle/competitive-companion' },
    ],
    steps: ['Add the extension.', 'Open a problem on Codeforces, CodeChef, AtCoder or another site it knows, and click the green + in the browser toolbar.', 'The problem arrives here with its sample tests: press Open now.'],
  },
  {
    id: 'cf-analytics', name: 'CF Analytics', icon: <PlatformIcon id="codeforces" />,
    purpose: 'Charts on any Codeforces profile: rating, tags, verdicts.',
    links: [{ label: 'Chrome or Brave', href: 'https://chromewebstore.google.com/detail/cf-analytics/hhljbjodjdbjbggddjaidojnlmaobcpo' }],
    steps: ['Add the extension.', 'Open any Codeforces profile.'],
  },
];

function Status({ s }: { s: CompanionStatus }) {
  if (s.off) return <span className="set-ext-status" role="status"><CircleAlert aria-hidden="true" />Off: problems sent by the extension are not taken</span>;
  if (s.error) return <span className="set-ext-status is-bad" role="status"><CircleAlert aria-hidden="true" />{s.error}</span>;
  if (!s.listening) return <span className="set-ext-status" role="status"><CircleAlert aria-hidden="true" />Not listening</span>;
  return (
    <span className="set-ext-status is-ok" role="status">
      <CircleCheck aria-hidden="true" />Listening on port <span className="num">{s.port}</span>
      {s.last && <span className="set-ext-last"> · last: {s.last.name}</span>}
    </span>
  );
}

export function Extensions({ companion, onCompanion }: { companion?: CompanionStatus; /** Given: a switch turns the receiver on and off. */ onCompanion?(on: boolean): void }) {
  return (
    <ul className="set-ext" aria-label="Browser extensions">
      {EXTENSIONS.map((x) => (
        <li key={x.id} className="set-ext-row" data-ext={x.id}>
          <span className="set-ext-icon">{x.icon}</span>
          <div className="set-ext-main">
            <div className="set-ext-name"><b>{x.name}</b>{x.by && <span className="set-ext-by">by {x.by}</span>}</div>
            <div className="set-ext-purpose">{x.purpose}</div>
            {x.id === 'competitive-companion' && companion && <Status s={companion} />}
            {x.id === 'competitive-companion' && companion && onCompanion && (
              <Switch checked={!companion.off} onChange={onCompanion} tip="Off when you send problems to another tool only, such as CPH in VS Code">Take problems from this extension</Switch>
            )}
            <div className="set-ext-more">
              <details className="set-ext-steps">
                <summary><ChevronDown className="fold-arrow" aria-hidden="true" />Setup, {x.steps.length} steps</summary>
                <ol>{x.steps.map((s) => <li key={s}>{s}</li>)}</ol>
              </details>
              {x.links.slice(1).map((l) => <a key={l.href} className="set-ext-alt" href={l.href} target="_blank" rel="noreferrer" data-ext-link={x.id}>{l.label}</a>)}
            </div>
          </div>
          <a className="btn btn-sm set-ext-add" href={x.links[0].href} target="_blank" rel="noreferrer" data-ext-link={x.id}>
            <ExternalLink aria-hidden="true" />Add to {x.links[0].label}
          </a>
        </li>
      ))}
    </ul>
  );
}
