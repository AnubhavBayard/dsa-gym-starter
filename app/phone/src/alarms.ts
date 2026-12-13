// The Android side (android/app/src/main/java/com/dsagym/phone/ContestAlarmsPlugin.java): it reads the contest lists,
// keeps them, and sets one alarm clock per contest, `lead` minutes before its start. In a browser, web.ts stands in.
import { registerPlugin } from '@capacitor/core';

export interface PhoneContest {
  platform: string;
  id: string;
  name: string;
  start: number; // ms
  minutes: number;
  url: string;
}

export interface AlarmState {
  at: number | null; // last read of the lists, ms
  errors: Record<string, string>; // platform: why its list was not read (its earlier contests are kept)
  list: PhoneContest[]; // not over yet, soonest first
  on: boolean;
  off: string[]; // platforms switched off: not listed, no alarm
  muted: string[]; // keyOf() of contests he turned the bell off for
  lead: number; // minutes before the start
  next: { name: string; at: number } | null; // the next alarm that is set
  perms: { notify: boolean; fullScreen: boolean };
}

type Prefs = Partial<Pick<AlarmState, 'on' | 'off' | 'muted'>>;

export interface ContestAlarms {
  state(): Promise<AlarmState>;
  refresh(): Promise<AlarmState>;
  set(prefs: Prefs): Promise<AlarmState>;
  test(): Promise<AlarmState>;
  allowNotify(): Promise<AlarmState>;
  allowFullScreen(): Promise<AlarmState>;
}

export const keyOf = (c: PhoneContest) => `${c.platform}:${c.id}`;

export const Alarms = registerPlugin<ContestAlarms>('ContestAlarms', { web: () => import('./web').then((m) => m.web) });
