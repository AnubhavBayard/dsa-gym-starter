// The phone app's link and install steps: a tab in Settings, and part of the first run's extras (Setup.tsx).
import { useMemo, useState } from 'react';
import { encode } from 'uqr';
import { ChevronDown, Laptop } from '../ui/icons';
import './setup.css';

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

/** The phone app, for the kind of phone picked: Android scans the code and installs the .apk; an iPhone takes no app from a
 *  link, so its .ipa goes in from a computer. `fold`: the steps wait behind a click. */
export function PhoneApp({ url, fold }: { url: string; fold?: boolean }) {
  const [os, setOs] = useState<'android' | 'iphone'>('android');
  const android = os === 'android';
  const page = (text: string) => <a href={url} target="_blank" rel="noreferrer">{text}</a>;
  const steps = android ? (
    <ol className="setup-steps">
      <li>Scan this with the phone's camera, or open {page('the release page')} on it.</li>
      <li>Under Assets, tap the <code>.apk</code> file, then open the download.</li>
      <li>Allow the browser to install apps, tap Install, and allow notifications in the app.</li>
    </ol>
  ) : (
    <ol className="setup-steps">
      <li>On a Mac or Windows computer, download the <code>.ipa</code> under Assets on {page('the release page')}, and install <a href="https://sideloadly.io" target="_blank" rel="noreferrer">Sideloadly</a>.</li>
      <li>Connect the iPhone, open the <code>.ipa</code> in Sideloadly, and sign it with your Apple ID.</li>
      <li>On the iPhone, trust your Apple ID in Settings, General, VPN &amp; Device Management, and turn on Developer Mode in Privacy &amp; Security.</li>
      <li>Open the app and allow alarms and notifications. With a free Apple ID, repeat step 2 every 7 days.</li>
    </ol>
  );
  return (
    <div className="setup-phone-row" data-phone={os}>
      {/* the same place for both, so the switch stays put under the pointer */}
      {android ? <Qr text={url} /> : <div className="setup-qr setup-no-qr"><Laptop aria-hidden="true" />Installed from a computer</div>}
      <div className="setup-phone-text">
        <div className="seg" role="group" aria-label="Your phone">
          <button type="button" className={android ? 'is-on' : undefined} aria-pressed={android} data-os="android" onClick={() => setOs('android')}>Android</button>
          <button type="button" className={android ? undefined : 'is-on'} aria-pressed={!android} data-os="iphone" onClick={() => setOs('iphone')}>iPhone</button>
        </div>
        <span className="setup-soft">{android ? 'An alarm 15 minutes before each contest.' : 'An alarm 15 minutes before each contest (iOS 26). On iOS 16 to 18, a notification.'}</span>
        {fold ? <details className="set-ext-steps"><summary><ChevronDown className="fold-arrow" aria-hidden="true" />Install, {android ? 3 : 4} steps</summary>{steps}</details> : steps}
      </div>
    </div>
  );
}
