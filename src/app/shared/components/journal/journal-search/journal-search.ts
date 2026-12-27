import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, linkedSignal, output, viewChild,
} from '@angular/core';

import { SaveProblem } from '../../save-problem/save-problem';
import { AudienceMark } from '../audience/audience-mark';
import { AnyJournalIndex, AnyJournalSearchHit } from '../journal-contents';
import { LoadablePictures } from '../journal-pictures';
import { JournalSpot } from '../journal-place';
import { JournalSearchState } from './journal-search-state';
import { markWords, startNearMatch } from './mark-words';

/** Longer words are cut where they are quoted back. */
const MAX_QUOTED = 42;

/**
 * The search field of a Journal view and, from two letters on, the hits in place of what is projected. What
 * has `tools` stands beside the field.
 */
@Component({
  selector: 'app-journal-search',
  imports: [AudienceMark, SaveProblem],
  templateUrl: './journal-search.html',
  styleUrls: ['./journal-search.css', '../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onShortcut($event)' },
})
export class JournalSearch {
  readonly search = inject(JournalSearchState);
  private readonly document = inject(DOCUMENT);

  readonly campaignId = input.required<number>();
  readonly index = input.required<AnyJournalIndex>();
  /** The host has a button for the field, which is only on screen once that was used. */
  readonly isBehindButton = input(false);
  /** The page that is open beside the hits. */
  readonly openPageId = input<string | null>(null);
  readonly go = output<JournalSpot>();
  /** The GM wants a page with the title they searched for. */
  readonly newPage = output<string>();

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  readonly pictures = new LoadablePictures(this.campaignId);
  private readonly hasPages = computed(() => this.index().pages.length > 0);
  readonly hasField = computed(() => this.hasPages() && (!this.isBehindButton() || this.search.isOpen() || this.search.words() !== ''));
  readonly isSearching = computed(() => this.hasPages() && this.search.isSearching());
  readonly players = computed(() => {
    const index = this.index();
    return 'players' in index ? index.players : [];
  });
  readonly canCreate = computed(() => {
    const index = this.index();
    return 'isEnded' in index && !index.isEnded;
  });

  readonly rows = computed(() => (this.search.hits() ?? []).map(hit => ({
    hit,
    title: markWords(hit.title, this.search.query()),
    snippet: hit.snippet ? startNearMatch(markWords(hit.snippet, this.search.query())) : null,
  })));
  /** The hit that Enter opens. */
  readonly active = linkedSignal({ source: () => this.search.hits(), computation: () => 0 });
  readonly quoted = computed(() => {
    const query = this.search.query();
    return query.length > MAX_QUOTED ? `“${query.slice(0, MAX_QUOTED - 2).trim()}…”` : `“${query}”`;
  });

  focus(): void {
    this.field()?.nativeElement.focus();
  }

  onInput(event: Event): void {
    this.search.words.set((event.target as HTMLInputElement).value);
  }

  clear(): void {
    this.search.words.set('');
    this.focus();
  }

  open({ pageId, partId }: AnyJournalSearchHit): void {
    this.go.emit({ kind: 'page', pageId, partId });
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      this.move(event, event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      const row = this.rows()[this.active()];
      // Not while the hits are still those of what was typed a moment ago.
      if (row && this.search.isAnswered()) this.open(row.hit);
    } else if (event.key === 'Escape' && this.search.words()) {
      // Used up on the text, so that nothing else closes with it.
      event.preventDefault();
      this.search.words.set('');
    }
  }

  /** Ctrl+K, or Cmd+K. "/" belongs to the rules. */
  onShortcut(event: KeyboardEvent): void {
    const isShortcut = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k';
    const field = this.field()?.nativeElement;
    if (!isShortcut || event.defaultPrevented || !field || this.document.querySelector('[aria-modal="true"]')) return;
    field.focus();
    // In a tab that isn't open the field takes no focus, and the key stays the browser's.
    if (this.document.activeElement !== field) return;
    event.preventDefault();
    field.select();
  }

  private move(event: KeyboardEvent, step: number): void {
    const last = this.rows().length - 1;
    if (last < 0) return;
    event.preventDefault();
    this.active.update(at => Math.min(last, Math.max(0, at + step)));
    const id = `journal-hit-${this.rows()[this.active()].hit.pageId}`;
    this.document.getElementById(id)?.scrollIntoView?.({ block: 'nearest' });
  }
}
