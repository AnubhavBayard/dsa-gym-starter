// Listens where Competitive Companion posts a problem (shared/companion.ts). It takes one of the ports the extension
// tries by default, so there is nothing to set: he installs the extension and presses its button on a problem page.
// Only this computer reaches it (127.0.0.1). A web page cannot post here: the request must be JSON (a page needs the
// browser's permission for that, which is never given: no CORS answer) and its Origin, if any, must be an extension's.
import http from 'node:http';
import { COMPANION_LIMITS, parseCompanion, writeCompanionProblem } from '../shared/companion';
import { loadConfig } from '../shared/store';

/** The extension's default ports, tried in this order. Not 27121: the VS Code helper CPH listens there, and the gym never
 *  takes its place (the extension sends to every port, so both get the problem). */
export const COMPANION_PORTS = [10045, 10043, 10042, 6174, 4244, 1327];
const PER_MINUTE = 40; // a whole contest sent at once is about a dozen problems

export interface CompanionStatus { port: number; listening: boolean; off: boolean; error?: string; last?: { name: string; at: string } }
let status: Omit<CompanionStatus, 'off'> = { port: 0, listening: false };
const off = () => loadConfig().companion === false; // his switch in Settings: the port stays taken, problems are refused
export const companionStatus = (): CompanionStatus => ({ ...status, off: off() });

const recent: number[] = [];
function allow(now = Date.now()): boolean {
  while (recent.length && now - recent[0] > 60_000) recent.shift();
  if (recent.length >= PER_MINUTE) return false;
  recent.push(now);
  return true;
}

/** `port` is where it listens; a request names it in its Host header (anything else is a page of another site resolving to this computer). */
export function companionHandler(port: () => number, onProblem: (id: string, refreshed: boolean) => void) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const done = (code: number) => {
      if (res.headersSent) return;
      res.writeHead(code, { 'content-length': 0 });
      res.end();
    };
    const origin = req.headers.origin;
    const refuse = (code: number) => {
      req.resume(); // let what it is still sending arrive, so it reads the answer and not a broken connection
      done(code);
    };
    if (req.method !== 'POST' || req.url !== '/') return refuse(404);
    if (![`localhost:${port()}`, `127.0.0.1:${port()}`].includes(String(req.headers.host))) return refuse(403);
    if (origin !== undefined && !/^(chrome|moz)-extension:\/\/[\w-]+$/.test(origin)) return refuse(403);
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] ?? ''))) return refuse(415);
    if (off()) return refuse(503);
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (d: Buffer) => {
      size += d.length;
      if (size > COMPANION_LIMITS.body) {
        done(413);
        req.destroy();
      } else chunks.push(d);
    });
    req.on('error', () => {});
    req.on('end', () => {
      if (res.headersSent) return;
      try {
        const problem = parseCompanion(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        if (!allow()) return done(429);
        const { id, refreshed } = writeCompanionProblem(problem);
        status = { ...status, last: { name: problem.name, at: new Date().toISOString() } };
        done(200);
        onProblem(id, refreshed);
      } catch {
        done(400); // not a problem: nothing is kept
      }
    });
  };
}

/** Starts listening on the first free port. A server under test takes none of the extension's ports (the real app on
 *  this computer may be listening there) unless the test names one in GYM_COMPANION_PORT. */
export function startCompanion(onProblem: (id: string, refreshed: boolean) => void): void {
  const asked = process.env.GYM_COMPANION_PORT;
  if (asked === 'off' || (process.env.GYM_NO_SYNC === '1' && !asked)) return;
  const ports = asked ? [Number(asked)] : COMPANION_PORTS;
  const tryPort = (i: number) => {
    if (i >= ports.length) {
      status = { port: 0, listening: false, error: 'Other programs have every port the extension sends to.' };
      return;
    }
    const server = http.createServer(companionHandler(() => ports[i], onProblem));
    server.once('error', () => tryPort(i + 1)); // taken by another helper, or by another DSA Gym
    server.listen(ports[i], '127.0.0.1', () => {
      server.removeAllListeners('error');
      server.on('error', () => {}); // a broken connection must not stop the app
      status = { ...status, port: ports[i], listening: true };
    });
  };
  tryPort(0);
}
