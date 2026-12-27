import { Injectable } from '@angular/core';

import { KeptOnDevice, newKey } from './kept-on-device';
import { PageForm } from './page-editor/page-form';
import { READERS_OF_HIDDEN_PAGE } from './readers-changed';

/** A page as it was written on this device, from the first change until the server has it. */
export interface JournalDraft {
  /** Null for a page that was never saved. */
  readonly pageId: string | null;
  /** The version of the page that the writing began from. */
  readonly version: number;
  /** Who read the page when the GM last saw it here. */
  readonly readers: string;
  readonly start: PageForm;
  readonly form: PageForm;
  /** Sent without an answer coming back, so the server may or may not have it. */
  readonly unanswered: PageForm | null;
}

export interface StoredDraft extends JournalDraft {
  readonly key: string;
}

/**
 * The pages that are written in the Journal and not saved. See {@link KeptOnDevice} for who is shown them and for how long.
 *
 * Each page being written has a draft of its own, also when the same one is open in two tabs. Whoever goes on
 * with a draft makes a new one of it and removes the old.
 */
@Injectable({ providedIn: 'root' })
export class JournalDrafts {
  private readonly kept = new KeptOnDevice('journal-draft');

  /** For one more draft. */
  newKey(campaignId: number): string {
    return this.kept.key(campaignId, newKey());
  }

  /** Everything this user has not saved in a campaign, oldest first. Tracked like a signal. */
  of(campaignId: number): StoredDraft[] {
    return this.kept.of(campaignId).map(([key, raw]) => parse(key, raw)).filter(draft => draft !== null);
  }

  has(key: string): boolean {
    return this.kept.has(key);
  }

  /** @returns whether the device kept it */
  write(key: string, draft: JournalDraft): boolean {
    return this.kept.write(key, JSON.stringify(draft));
  }

  remove(key: string): void {
    this.kept.remove(key);
  }

  /** The pages that would be lost with this tab. */
  unkeptTitles(): string[] {
    return this.kept.notKept().map(([key, raw]) => parse(key, raw)?.form.title.trim() || 'without a title');
  }
}

/** Null for something damaged, which must not keep the Journal from opening. */
function parse(key: string, raw: string): StoredDraft | null {
  try {
    const { pageId, version, readers, start, form, unanswered } = JSON.parse(raw) as Partial<JournalDraft>;
    if (!isForm(start) || !isForm(form)) return null;
    return { key, pageId: pageId ?? null, version: version ?? 0, readers: readers ?? READERS_OF_HIDDEN_PAGE, start, form, unanswered: isForm(unanswered) ? unanswered : null };
  } catch {
    return null;
  }
}

function isForm(form: PageForm | null | undefined): form is PageForm {
  return typeof form?.title === 'string' && Array.isArray(form.parts);
}
