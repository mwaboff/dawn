import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';

import { AuthService } from '../../../core/services/auth.service';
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
 * What is written in the Journal and not saved, kept on the device: it outlives a closed tab, a lost session
 * and signing out. A draft belongs to one user and one campaign, so nobody else is shown it.
 *
 * Each page being written has a draft of its own, also when the same one is open in two tabs. Whoever goes on
 * with a draft makes a new one of it and removes the old.
 *
 * If the device keeps nothing, drafts live as long as the app is open, and the browser asks before it closes.
 */
@Injectable({ providedIn: 'root' })
export class JournalDrafts {
  private readonly authService = inject(AuthService);
  /** What the device couldn't keep, by key. */
  private readonly unkept = signal<ReadonlyMap<string, string>>(new Map());
  /** Goes up with each change to what is stored, which is no signal itself. */
  private readonly changes = signal(0);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    // Another tab has written or saved something.
    fromEvent(window, 'storage').pipe(takeUntilDestroyed()).subscribe(() => this.changes.update(n => n + 1));
    fromEvent(window, 'beforeunload').pipe(takeUntilDestroyed()).subscribe(event => {
      if (this.unkeptTitles().length > 0) event.preventDefault();
    });
  }

  /** For one more draft. The time comes first, so that they can be sorted. */
  newKey(campaignId: number): string {
    return `${this.prefix(campaignId)}${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  /** Everything this user has not saved in a campaign, oldest first. Tracked like a signal. */
  of(campaignId: number): StoredDraft[] {
    this.changes();
    const found = this.find(this.prefix(campaignId));
    return [...found.keys()].sort().map(key => parse(key, found.get(key)!)).filter(draft => draft !== null);
  }

  has(key: string): boolean {
    return this.find(key).size > 0;
  }

  /** @returns whether the device kept it. Storage can be full or blocked, and a draft of nobody would be everybody's. */
  write(key: string, draft: JournalDraft): boolean {
    const raw = JSON.stringify(draft);
    const isKept = !key.startsWith(prefixOf(undefined)) && keepOnDevice(key, raw);
    this.setUnkept(key, isKept ? null : raw);
    this.changes.update(n => n + 1);
    return isKept;
  }

  remove(key: string): void {
    this.setUnkept(key, null);
    try {
      localStorage.removeItem(key);
    } catch {
      // Blocked storage holds no draft either.
    }
    this.changes.update(n => n + 1);
  }

  /** The pages that would be lost with this tab. */
  unkeptTitles(): string[] {
    const prefix = this.prefix();
    return [...this.unkept()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, raw]) => parse(key, raw)?.form.title.trim() || 'without a title');
  }

  private prefix(campaignId?: number): string {
    return `${prefixOf(this.authService.user()?.id)}${campaignId === undefined ? '' : `${campaignId}:`}`;
  }

  private find(prefix: string): Map<string, string> {
    return new Map([...keptOnDevice(prefix), ...[...this.unkept()].filter(([key]) => key.startsWith(prefix))]);
  }

  private setUnkept(key: string, raw: string | null): void {
    this.unkept.update(before => {
      const drafts = new Map(before);
      if (raw === null) drafts.delete(key);
      else drafts.set(key, raw);
      return drafts;
    });
  }
}

function prefixOf(userId: number | undefined): string {
  return `journal-draft:${userId}:`;
}

function keepOnDevice(key: string, raw: string): boolean {
  try {
    localStorage.setItem(key, raw);
    return true;
  } catch {
    return false;
  }
}

function keptOnDevice(prefix: string): [string, string][] {
  try {
    return Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => [key, localStorage.getItem(key) ?? '']);
  } catch {
    return [];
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
