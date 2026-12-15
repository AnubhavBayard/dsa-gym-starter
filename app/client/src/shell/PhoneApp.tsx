// The phone app's files and install steps: a tab in Settings, and part of the first run's extras (Setup.tsx). The files
// download right here (server/index.ts DOWNLOADS); only the two plain links open in his browser.
import { useMemo, useState } from 'react';
import { encode } from 'uqr';
import { ChevronDown, Download } from '../ui/icons';
import type { SetupInfo } from './Setup';
import './setup.css';

/** It puts an .ipa on an iPhone, from Windows or a Mac: [for, /api/download/<key>, file name] */
const SIDELOADLY = [['Windows', 'sideloadly-windows', 'SideloadlySetup64.exe'], ['Mac', 'sideloadly-mac', 'SideloadlySetup.dmg']];

/** A QR code of `text`, drawn as one SVG path (uqr's matrix, quiet zone included). */
function Qr({ text }: { text: string }) {
  const { size, d } = useMemo(() => {
    const q = encode(text, { ecc: 'L', border: 2 }); // on a screen nothing smudges it: the fewest, largest squares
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

/** The phone app, for the kind of phone picked: Android scans the code, which is the .apk itself; an iPhone takes no app
 *  from a link, so its .ipa goes in from a computer. `files` are '' until the latest release was read (offline): then the
 *  release page stands in. `fold`: the steps wait behind a click. */
export function PhoneApp({ url, files, fold }: { url: string; files: SetupInfo['phoneFiles']; fold?: boolean }) {
  const [os, setOs] = useState<'android' | 'iphone'>('android');
  const [got, setGot] = useState(''); // the file he asked for last: said here, as a toast would be behind the dialog
  const android = os === 'android';
  const get = (key: string, name: string) => ({ href: `/api/download/${key}`, download: name, 'data-get': key, onClick: () => setGot(name) });
  const out = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer">{text}</a>;
  const ipa = `dsa-gym-${files.version}.ipa`;
  const steps = android ? (
    <ol className="setup-steps">
      <li>Scan this with the phone's camera{files.apk ? ': the download starts by itself.' : <>, then tap the <code>.apk</code> under Assets.</>}</li>
      <li>Open the download, allow the browser to install apps, and tap Install.</li>
      <li>Open DSA Gym and allow notifications.</li>
    </ol>
  ) : (
    <ol className="setup-steps">
      <li>Download the app and Sideloadly. Sideloadly runs on Windows or a Mac: on Linux, copy both files to one.</li>
      <li>On Windows it also needs Apple's own iTunes and iCloud, not the Microsoft Store ones: {out('https://sideloadly.io/#download', 'get both here')}.</li>
      <li>Connect the iPhone, open the <code>.ipa</code> in Sideloadly, and sign it with your Apple ID.</li>
      <li>On the iPhone, trust your Apple ID in Settings, General, VPN &amp; Device Management, and turn on Developer Mode in Privacy &amp; Security.</li>
      <li>Open DSA Gym and allow alarms and notifications. With a free Apple ID, repeat step 3 every 7 days.</li>
    </ol>
  );
  return (
    <div className="setup-phone-row" data-phone={os}>
      {/* the same place for both, so the switch stays put under the pointer */}
      {android ? <Qr text={files.apk || url} />
        : files.ipa ? <a className="setup-qr setup-get" {...get('ipa', ipa)}><Download aria-hidden="true" /><b>Download the app</b><span>{ipa}</span></a>
        : <a className="setup-qr setup-get" href={url} target="_blank" rel="noreferrer" data-get="page"><Download aria-hidden="true" /><b>Get the app</b><span>the .ipa under Assets</span></a>}
      <div className="setup-phone-text">
        <div className="seg" role="group" aria-label="Your phone">
          <button type="button" className={android ? 'is-on' : undefined} aria-pressed={android} data-os="android" onClick={() => setOs('android')}>Android</button>
          <button type="button" className={android ? undefined : 'is-on'} aria-pressed={!android} data-os="iphone" onClick={() => setOs('iphone')}>iPhone</button>
        </div>
        <span className="setup-soft">{android ? 'An alarm 15 minutes before each contest.' : 'An alarm 15 minutes before each contest (iOS 26). On iOS 16 to 18, a notification.'}</span>
        {!android && (
          <div className="setup-gets">
            {SIDELOADLY.map(([on, key, name]) => <a key={key} className="btn btn-sm" {...get(key, name)}><Download aria-hidden="true" />Sideloadly for {on}</a>)}
          </div>
        )}
        {!android && got && <span className="setup-soft" role="status">Downloading {got} to your Downloads folder.</span>}
        {fold ? <details className="set-ext-steps"><summary><ChevronDown className="fold-arrow" aria-hidden="true" />Install, {android ? 3 : 5} steps</summary>{steps}</details> : steps}
        {/* readable, so it can be typed on the phone or on another computer */}
        <span className="setup-soft setup-note">All files: {out(url, url.replace('https://', ''))}</span>
      </div>
    </div>
  );
}
