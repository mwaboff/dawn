import { JournalSession } from '../../../models/journal-api.model';
import { describeDay } from '../journal-contents';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The day where the user is, as the server writes one: "2026-12-20". */
export function toDay(time: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;
}

/** A session that still runs, but was not tonight. One that goes on past midnight is. */
export function isForgotten({ date, running }: JournalSession, now = Date.now()): boolean {
  return running && date !== undefined && date < toDay(new Date(now - DAY_MS));
}

/** What leads to the running session in a list. */
export function rowOfRunning(session: JournalSession): { label: string; note: string } {
  const name = `Session ${session.number}`;
  return isForgotten(session) ? { label: name, note: describeDay(session.date!) } : { label: 'Tonight', note: name };
}
