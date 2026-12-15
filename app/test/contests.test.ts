import './env';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as c from '../shared/contests';
import { lcSubmit } from '../shared/leetcode';
import { writeJson, P } from '../shared/store';

test('contests: each platform list is parsed; a sync drops finished ones, sorts, and keeps a failed platform\'s earlier contests', async () => {
  const cf = c.parseCodeforcesContests({ result: [
    { id: 1, name: 'Codeforces Round 9 (Div. 2)', phase: 'BEFORE', durationSeconds: 7200, startTimeSeconds: 2000000000 },
    { id: 2, name: 'Finals (Unrated, Online Mirror)', phase: 'CODING', durationSeconds: 18000, startTimeSeconds: 1999990000 },
    { id: 3, name: 'Kotlin Heroes', phase: 'BEFORE', durationSeconds: 3600, startTimeSeconds: 2000100000 },
    { id: 4, name: 'Old Round (Div. 1)', phase: 'FINISHED', durationSeconds: 7200, startTimeSeconds: 1000 },
    { id: 5, name: 'Round 10 (Div. 1)', phase: 'BEFORE', durationSeconds: 7200, startTimeSeconds: 2000200000 },
    { id: 6, name: 'Round 11 (Div. 1 + Div. 2)', phase: 'BEFORE', durationSeconds: 7200, startTimeSeconds: 2000300000 },
  ] });
  assert.deepEqual(cf.map((x) => [x.id, x.rated, x.minutes]), [['1', true, 120], ['2', false, 300], ['3', null, 60], ['5', null, 120], ['6', true, 120]]);
  assert.equal(cf[0].start, new Date(2000000000000).toISOString());
  assert.equal(cf[0].url, 'https://codeforces.com/contests/1');
  const lc = c.parseLeetCodeContests({ data: { topTwoContests: [{ title: 'Weekly Contest 1', titleSlug: 'weekly-contest-1', startTime: 2000003600, duration: 5400 }] } });
  assert.deepEqual([lc[0].rated, lc[0].minutes, lc[0].url], [true, 90, 'https://leetcode.com/contest/weekly-contest-1']);
  const cc = c.parseCodeChefContests({ present_contests: [], future_contests: [
    { contest_code: 'START1', contest_name: 'Starters 1 (Rated till 5 stars)', contest_start_date_iso: '2033-05-18T20:00:00+05:30', contest_duration: '120' },
    { contest_code: 'FUN', contest_name: 'Fun Cup', contest_start_date_iso: '2033-05-19T20:00:00+05:30', contest_duration: '60' },
  ] });
  assert.deepEqual(cc.map((x) => [x.id, x.rated, x.start]), [['START1', true, '2033-05-18T14:30:00.000Z'], ['FUN', null, '2033-05-19T14:30:00.000Z']]);
  const hr = c.parseHackerRankContests({ models: [{ slug: 'h1', name: 'Hack', rated: false, ended: false, epoch_starttime: 2000000000, epoch_endtime: 2000086400 }, { slug: 'h0', name: 'Over', rated: true, ended: true, epoch_starttime: 5, epoch_endtime: 6 }] });
  assert.deepEqual(hr.map((x) => [x.id, x.rated, x.minutes]), [['h1', false, 1440]]);

  const now = 2000000000000 - 3600000; // an hour before the Div. 2 round; the mirror is running
  const first = await c.syncContests({ codeforces: async () => cf.slice(0, 3), leetcode: async () => lc }, now);
  assert.deepEqual(first.list.map((x) => x.id), ['2', '1', 'weekly-contest-1', '3']);
  assert.deepEqual(first.errors, {});
  // LeetCode fails: its contest stays, with the reason; Codeforces now lists one contest only; a finished one is dropped
  const later = now + 6 * 3600000; // the mirror and the Div. 2 round are over
  const second = await c.syncContests({ codeforces: async () => cf.slice(0, 3), leetcode: async () => { throw new Error('HTTP 500'); } }, later);
  assert.deepEqual(second.list.map((x) => x.id), ['3']);
  assert.deepEqual(second.errors, { leetcode: 'HTTP 500' });
  const third = await c.syncContests({ codeforces: async () => cf.slice(0, 3), leetcode: async () => { throw new Error('HTTP 500'); } }, now);
  assert.deepEqual(third.list.map((x) => x.id), ['2', '1', '3'], 'the failed platform has nothing kept by now: its contest was dropped as finished');
  assert.deepEqual(c.loadContests().list.length, 3);
});

test('a running LeetCode contest stays through a sync that drops it, and LeetCode Submit refuses while it runs', async () => {
  const start = Date.parse('2033-01-02T02:30:00Z');
  const weekly = { platform: 'leetcode', id: 'weekly-contest-9', name: 'Weekly Contest 9', start: new Date(start).toISOString(), minutes: 90, rated: true, url: 'https://leetcode.com/contest/weekly-contest-9' };
  writeJson(P.data('contests.json'), { at: null, errors: {}, list: [weekly] });
  const during = start + 10 * 60000;
  const synced = await c.syncContests({ leetcode: async () => [] }, during); // the list no longer names the running contest
  assert.deepEqual(synced.list.map((x) => x.id), ['weekly-contest-9']);
  assert.equal(c.liveContest('leetcode', during)?.id, 'weekly-contest-9');
  assert.equal(c.liveContest('leetcode', start - 1), undefined, 'not before it starts');
  assert.equal(c.liveContest('leetcode', start + 90 * 60000), undefined, 'not once it ends');
  assert.equal(c.liveContest('codeforces', during), undefined);
  assert.deepEqual((await c.syncContests({ leetcode: async () => [] }, start + 91 * 60000)).list, [], 'dropped once over');

  assert.equal(process.env.GYM_NO_SYNC, '1', 'never let this test reach leetcode.com');
  // a contest running now: Submit stops before any LeetCode call; after it, GYM_NO_SYNC (test/env.ts) refuses the call
  const now = Date.now();
  writeJson(P.data('contests.json'), { at: null, errors: {}, list: [{ ...weekly, start: new Date(now - 60000).toISOString() }] });
  await assert.rejects(lcSubmit({ slug: 'two-sum', questionId: '1' } as any, 'class Solution {};'), /Submit to LeetCode is off while "Weekly Contest 9" runs \(until \d\d:\d\d\)/);
  writeJson(P.data('contests.json'), { at: null, errors: {}, list: [{ ...weekly, start: new Date(now - 91 * 60000).toISOString() }] });
  await assert.rejects(lcSubmit({ slug: 'two-sum', questionId: '1' } as any, 'class Solution {};'), /LeetCode calls are switched off here/, 'after the contest the guard lets it through');
});
