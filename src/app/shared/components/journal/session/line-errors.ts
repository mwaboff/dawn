import { GmJournalLine } from '../../../models/journal-api.model';
import { bodyOf, fieldErrorsOf } from '../../../utils/http-error.utils';
import { isNotAsSeen, isReadersChanged } from '../readers-changed';

/** Why a line is not saved, to go on "Not saved: ..." */
export const READERS_CHANGED = 'this line has other readers now';
export const NO_LONGER_LIVE = 'its end wasn’t sent';
export const CHANGED = 'it was changed on another device';
export const DELETED = 'it was deleted on another device';

/** The line has a text by now that wasn't written here, and that one stays. */
export class ChangedElsewhere extends Error {
  constructor(readonly line: GmJournalLine) {
    super(CHANGED);
  }
}

/** In the server's words where it has any for a user. */
export function refusalOf(error: unknown): string {
  if (isReadersChanged(error)) return READERS_CHANGED;
  if (isNotAsSeen(error)) return 'this line has changed in the meantime';
  return Object.values(fieldErrorsOf(error) ?? {}).join('. ') || bodyOf<{ message?: string }>(error)?.message || 'the server doesn’t take it';
}
