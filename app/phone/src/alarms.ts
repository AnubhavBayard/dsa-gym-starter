// The phone's own side (Android: android/app/src/main/java/com/dsagym/phone/ContestAlarmsPlugin.java; iPhone:
// ios/App/App/ContestAlarmsPlugin.swift): it reads the contest lists, keeps them, and sets one alarm per contest, `lead`
// minutes before its start. In a browser, web.ts stands in.
import { registerPlugin } from '@capacitor/core';

export interface PhoneContest {
  platform: string;
  id: string;
  name: string;
  start: number; // ms
  minutes: number;
  url: string;
  rated?: boolean | null; // as on the laptop (Rated.java = shared/contests.ts): null or missing = the list does not say
}

export interface AlarmState {
  at: number | null; // last read of the lists, ms
  errors: Record<string, string>; // platform: why its list was not read (its earlier contests are kept)
  list: PhoneContest[]; // not over yet, soonest first
  on: boolean;
  off: string[]; // platforms switched off: not listed, no alarm
  muted: string[]; // keyOf() of contests he turned the bell off for
  ratedOnly: boolean; // only contests known to be rated: listed and ringing
  lead: number; // minutes before the start: one of LEADS
  snooze: number; // minutes: SNOOZES
  ringFor: number; // minutes it keeps ringing: RINGS
  style: 'alarm' | 'notify'; // full-screen alarm, or one normal notification
  morning: number; // hour of the morning list (MORNINGS), 0 = off
  heads: number; // minutes before the start of a quiet heads-up (HEADS), 0 = off
  next: { name: string; at: number } | null; // the next alarm that is set
  perms: { notify: boolean; fullScreen: boolean }; // notify: what `style` needs to ring
  /** an iPhone only. alarms: it has real ones (iOS 26); notes: notifications are allowed (the morning list, heads-ups) */
  ios?: { alarms: boolean; notes: boolean };
}

// the choices Contests.java and Contests.swift accept (anything else is ignored there): keep all three in step
export const LEADS = [5, 10, 15, 30, 60];
export const SNOOZES = [5, 10, 15];
export const RINGS = [1, 5, 10];
export const MORNINGS = [0, 7, 8, 9];
export const HEADS = [0, 30, 60, 120];

export type Prefs = Partial<Pick<AlarmState, 'on' | 'off' | 'muted' | 'ratedOnly' | 'lead' | 'snooze' | 'ringFor' | 'style' | 'morning' | 'heads'>>;

export interface ContestAlarms {
  state(): Promise<AlarmState>;
  refresh(): Promise<AlarmState>;
  set(prefs: Prefs): Promise<AlarmState>;
  test(): Promise<AlarmState>;
  allowNotify(): Promise<AlarmState>;
  allowFullScreen(): Promise<AlarmState>;
}

export const keyOf = (c: PhoneContest) => `${c.platform}:${c.id}`;
/** "Rated only" keeps a contest known to be rated; unknown goes with unrated, as on the laptop's Contests page */
export const keeps = (s: Pick<AlarmState, 'off' | 'ratedOnly'>, c: PhoneContest) => !s.off.includes(c.platform) && (!s.ratedOnly || c.rated === true);

export const Alarms = registerPlugin<ContestAlarms>('ContestAlarms', { web: () => import('./web').then((m) => m.web) });
