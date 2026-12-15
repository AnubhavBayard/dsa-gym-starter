// Contests on the outside platforms, running and coming: read from their public lists (no login, no handle) into
// data/contests.json. The server reads them with the platforms' days (start, then every 30 minutes).
import { type Maintenance, SiteError, getJson, why } from './outside';
import { P, isoLocal, readJson, writeJson } from './store';

export interface Contest {
  platform: string; // a PLATFORMS id
  id: string;
  name: string;
  start: string; // ISO, UTC
  minutes: number;
  rated: boolean | null; // null: the platform's list does not say
  url: string;
}
export interface Contests { at: string | null; errors: Record<string, string>; list: Contest[]; maintenance?: Maintenance | null }
export type ContestPullers = Record<string, () => Promise<Contest[]>>;

export const loadContests = (): Contests => readJson<Contests>(P.data('contests.json'), { at: null, errors: {}, list: [] });
const iso = (ms: number) => new Date(ms).toISOString();
export const endsAt = (c: Contest) => Date.parse(c.start) + c.minutes * 60000;
const isLive = (c: Contest, now: number) => Date.parse(c.start) <= now && endsAt(c) > now;
/** The platform's contest running now, if the last list knew of one. */
export const liveContest = (platform: string, now = Date.now(), list = loadContests().list) => list.find((c) => c.platform === platform && isLive(c, now));

export function parseCodeforcesContests(json: any): Contest[] {
  return (json?.result ?? []).filter((c: any) => (c.phase === 'BEFORE' || c.phase === 'CODING') && c.startTimeSeconds).map((c: any) => ({
    platform: 'codeforces', id: String(c.id), name: String(c.name), start: iso(c.startTimeSeconds * 1000), minutes: Math.round(c.durationSeconds / 60),
    // a round for Div. 1 alone is rated, but not for him: no chip (the list does not know his division)
    rated: /unrated/i.test(c.name) ? false : /div\. ?1/i.test(c.name) && !/div\. ?[2-4]/i.test(c.name) ? null : /div\.|\brated|educational|global round/i.test(c.name) ? true : null,
    url: `https://codeforces.com/contests/${c.id}`,
  }));
}

/** LeetCode names only its next two; both kinds (Weekly, Biweekly) are rated. */
export function parseLeetCodeContests(json: any): Contest[] {
  const list = json?.data?.topTwoContests;
  // an empty answer is LeetCode failing: read as "no contest", it would drop the ones known before and say nothing
  if (!Array.isArray(list)) throw new SiteError(json?.errors?.[0]?.message || 'an empty answer', 'down');
  return list.map((c: any) => ({
    platform: 'leetcode', id: String(c.titleSlug), name: String(c.title), start: iso(c.startTime * 1000), minutes: Math.round(c.duration / 60),
    rated: true, url: `https://leetcode.com/contest/${c.titleSlug}`,
  }));
}

/** LeetCode's banner, "... scheduled maintenance on <strong>December 16, 2026, at 22:00 UTC</strong> for about 30 minutes":
 *  when, or null when it announces none (or words it another way). */
export function parseMaintenance(json: any): Maintenance | null {
  for (const a of json?.data?.siteAnnouncements ?? []) {
    const text = `${a.title} ${a.content}`.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const at = /maintenance/i.test(text) ? /([A-Z][a-z]+ \d{1,2}, \d{4}),? (?:at )?(\d{1,2}:\d{2}) UTC/.exec(text) : null;
    const start = at ? Date.parse(`${at[1]} ${at[2]} UTC`) : NaN;
    if (Number.isNaN(start)) continue;
    const long = /(\d+) (minute|hour)/.exec(text.slice(at!.index));
    return { start: iso(start), minutes: long ? Number(long[1]) * (long[2] === 'hour' ? 60 : 1) : 60 };
  }
  return null;
}

export function parseCodeChefContests(json: any): Contest[] {
  return [...(json?.present_contests ?? []), ...(json?.future_contests ?? [])].filter((c: any) => c.contest_start_date_iso).map((c: any) => ({
    platform: 'codechef', id: String(c.contest_code), name: String(c.contest_name), start: iso(Date.parse(c.contest_start_date_iso)), minutes: Number(c.contest_duration) || 0,
    rated: /unrated/i.test(c.contest_name) ? false : /\brated|starters/i.test(c.contest_name) ? true : null,
    url: `https://www.codechef.com/${c.contest_code}`,
  }));
}

export function parseHackerRankContests(json: any): Contest[] {
  return (json?.models ?? []).filter((c: any) => c.epoch_starttime && !c.ended).map((c: any) => ({
    platform: 'hackerrank', id: String(c.slug), name: String(c.name), start: iso(c.epoch_starttime * 1000), minutes: Math.round((c.epoch_endtime - c.epoch_starttime) / 60),
    rated: typeof c.rated === 'boolean' ? c.rated : null, url: `https://www.hackerrank.com/contests/${c.slug}`,
  }));
}

const askLeetCode = (query: string) => getJson('https://leetcode.com/graphql', {
  method: 'POST', headers: { 'content-type': 'application/json', referer: 'https://leetcode.com/contest/' }, body: JSON.stringify({ query }),
});
// asked apart from the contests, so that a change to its banner cannot cost the contest list
const readMaintenance = async () => parseMaintenance(await askLeetCode('{ siteAnnouncements { title content } }'));

const FETCH: ContestPullers = {
  codeforces: async () => parseCodeforcesContests(await getJson('https://codeforces.com/api/contest.list?gym=false')),
  leetcode: async () => parseLeetCodeContests(await askLeetCode('{ topTwoContests { title titleSlug startTime duration } }')),
  codechef: async () => parseCodeChefContests(await getJson('https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all')),
  hackerrank: async () => parseHackerRankContests(await getJson('https://www.hackerrank.com/rest/contests/upcoming?limit=30')),
  // shortcut: SmartInterviews has no public contest list (its pages need a login); add a reader when he gives one
};

let running: Promise<Contests> | null = null;

/** Reads every platform's list and writes data/contests.json: contests not yet over, soonest first. A platform that
 *  fails keeps the contests it gave before and says why. */
export function syncContests(pull: ContestPullers = FETCH, now = Date.now(), notice = pull === FETCH ? readMaintenance : async () => null): Promise<Contests> {
  running ??= (async () => {
    const before = loadContests();
    const errors: Record<string, string> = {};
    const told = notice().catch(() => null); // during the maintenance itself LeetCode may not say so: the notice read before stays
    const lists = await Promise.all(Object.entries(pull).map(async ([id, read]) => {
      try {
        return await read();
      } catch (e) {
        errors[id] = why(e, id);
        return before.list.filter((c) => c.platform === id);
      }
    }));
    const fresh = lists.flat();
    // a running contest stays even when its platform's list no longer names it (LeetCode's "next two" may drop one
    // once it starts: not confirmed); the LeetCode Submit guard reads it
    const seen = new Set(fresh.map((c) => `${c.platform}/${c.id}`));
    const list = [...fresh, ...before.list.filter((c) => isLive(c, now) && !seen.has(`${c.platform}/${c.id}`))].filter((c) => endsAt(c) > now).sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
    const out: Contests = { at: isoLocal(), errors, list, maintenance: (await told) ?? before.maintenance ?? null };
    writeJson(P.data('contests.json'), out);
    return out;
  })().finally(() => { running = null; });
  return running;
}
