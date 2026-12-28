import { Injectable, computed, effect, inject, signal } from '@angular/core';

import { EscapeStack } from '../../../../services/escape-stack.service';
import type { JournalTextarea } from './journal-textarea';
import { LinkablePage } from './short-links';

/** A link that is being written, while the pages to choose from are on screen. */
export interface PendingLink {
  /** What the link will replace. */
  readonly from: number;
  readonly to: number;
  /** Selected words that stay the words of the link. Empty: the page's title. */
  readonly words: string;
  readonly query: string;
  /** Opened with the button, which brings a search field. Otherwise `[[` was typed. */
  readonly isSearch: boolean;
}

const MOST_CHOICES = 8;
let editors = 0;

const simplified = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase();

/** Titles that hold the query, ignoring case and accents, those that begin with it first. */
function matchingPages(pages: readonly LinkablePage[], query: string): LinkablePage[] {
  const wanted = simplified(query.trim());
  const begins = (page: LinkablePage) => simplified(page.title).startsWith(wanted);
  return pages
    .filter(page => simplified(page.title).includes(wanted))
    .sort((a, b) => Number(begins(b)) - Number(begins(a)));
}

/** The pages the list shows. */
export function findPages(pages: readonly LinkablePage[], query: string): LinkablePage[] {
  return matchingPages(pages, query).slice(0, MOST_CHOICES);
}

/**
 * What the text boxes of one editor share with its row of buttons: which box the buttons act on, and the
 * link that is being written. The editor provides it (`providers: [JournalTextEditing]`), and puts
 * `app-journal-textarea` and one `app-journal-textarea-bar` inside.
 */
@Injectable()
export class JournalTextEditing {
  /** The box that had the focus last. */
  readonly box = signal<JournalTextarea | null>(null);
  readonly link = signal<PendingLink | null>(null);
  /** The box whose selected lines were to be hidden and have no words. Until something is written there. */
  readonly nothingToHide = signal<JournalTextarea | null>(null);
  private readonly matches = computed(() => matchingPages(this.box()?.pages() ?? [], this.link()?.query ?? ''));
  readonly choices = computed(() => this.matches().slice(0, MOST_CHOICES));
  readonly hasMore = computed(() => this.matches().length > MOST_CHOICES);
  /** The choice that Enter takes. */
  readonly highlighted = signal(0);
  readonly listId = `journal-pages-${++editors}`;

  /** Which page each name in a short link has meant since the editor opened. See `PageNames`. */
  readonly usedNames = new Map<string, LinkablePage>();

  private readonly isLinking = computed(() => this.link() !== null);
  /** Where a `[[` stands whose list was closed with Escape. */
  private dismissed: number | null = null;

  constructor() {
    const escapes = inject(EscapeStack);
    effect(onCleanup => {
      if (this.isLinking()) onCleanup(escapes.addWindow(() => this.close()));
    });
  }

  focused(box: JournalTextarea): void {
    this.box.set(box);
    if (this.link()?.isSearch) this.link.set(null);
  }

  left(box: JournalTextarea): void {
    this.written(box);
    if (this.box() !== box) return;
    this.box.set(null);
    this.link.set(null);
  }

  written(box: JournalTextarea): void {
    if (this.nothingToHide() === box) this.nothingToHide.set(null);
  }

  /** The text of a box was replaced from outside: what was being written there is gone. */
  forget(box: JournalTextarea): void {
    const link = this.link();
    if (this.box() !== box || !link) return;
    this.link.set(null);
    if (link.isSearch) box.focus();
  }

  /** What stands open before the caret after typing or moving it. */
  typed(open: { from: number; to: number; query: string } | null): void {
    if (!open || open.from !== this.dismissed) this.dismissed = null;
    if (!open || this.dismissed !== null) {
      if (!this.link()?.isSearch) this.link.set(null);
      return;
    }
    if (this.link()?.query !== open.query) this.highlighted.set(0);
    this.link.set({ ...open, words: '', isSearch: false });
  }

  /** The link button: opens the search for the selection, or closes it again. */
  toggleSearch(): void {
    const box = this.box();
    if (!box) return;
    const typed = this.link();
    if (typed?.isSearch) {
      this.close();
      return;
    }
    this.highlighted.set(0);
    // After a `[[` the search takes over, so that the brackets don't stay in the text.
    if (typed) {
      this.link.set({ ...typed, isSearch: true });
      return;
    }
    const { from, to, words } = box.selection();
    const query = findPages(box.pages(), words).length > 0 ? words.trim() : '';
    this.link.set({ from, to, words, query, isSearch: true });
  }

  search(query: string): void {
    this.highlighted.set(0);
    this.link.update(link => link && { ...link, query });
  }

  choose(page: LinkablePage): void {
    const link = this.link();
    if (!link) return;
    this.link.set(null);
    this.box()?.writeLink(link, page);
  }

  close(): void {
    const link = this.link();
    if (!link) return;
    this.link.set(null);
    if (link.isSearch) this.box()?.focus();
    else this.dismissed = link.from;
  }

  /** Arrows, Enter and Tab while the list is open. Returns whether the key was used. */
  onListKey(event: KeyboardEvent): boolean {
    // The Enter that confirms a word of an input method belongs to it.
    if (event.isComposing) return false;
    const choices = this.link() ? this.choices() : [];
    if (choices.length === 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) this.highlighted.update(at => (at + step + choices.length) % choices.length);
    else if (event.key === 'Enter' || event.key === 'Tab') this.choose(choices[this.highlighted()]);
    else return false;
    event.preventDefault();
    return true;
  }
}
