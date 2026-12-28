import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input, linkedSignal, output, viewChild,
} from '@angular/core';

import { JournalAudience } from '../../../models/journal-api.model';
import { SaveProblem } from '../../save-problem/save-problem';
import { AudienceMark } from '../audience/audience-mark';
import { Unsure, partReaders } from '../audience/part-readers';
import { AnyJournalIndex, AnyJournalSearchHit, audienceOfPage, playersOf } from '../journal-contents';
import { LoadablePictures } from '../journal-pictures';
import { JournalSpot } from '../journal-place';
import { quoted } from '../quoted';
import { JournalSearchState } from './journal-search-state';
import { markMatches, startNearMatch } from './mark-matches';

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
  /** Offers to make a page of what was searched for. */
  readonly canCreate = input(false);
  /** The pages of which it isn't sure who sees them. */
  readonly unsure = input<ReadonlyMap<string, Unsure>>(new Map());
  readonly go = output<JournalSpot>();
  /** The GM wants a page with the title they searched for. */
  readonly newPage = output<string>();

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  /** The hits and what is said about them, above "New page". */
  private readonly above = viewChild<ElementRef<HTMLElement>>('above');
  private heldFor: string | undefined;

  readonly pictures = new LoadablePictures(this.campaignId);
  private readonly hasPages = computed(() => this.index().pages.length > 0);
  readonly hasField = computed(() => this.hasPages() && (!this.isBehindButton() || this.search.isOpen() || this.search.words() !== ''));
  readonly isSearching = computed(() => this.hasPages() && this.search.isSearching());
  readonly players = computed(() => playersOf(this.index()));

  readonly rows = computed(() => (this.search.hits() ?? []).map(hit => ({
    hit,
    title: markMatches(hit.title, this.search.query()),
    snippet: hit.snippet ? startNearMatch(markMatches(hit.snippet, this.search.query())) : null,
    readers: this.readersOf(hit),
  })));
  /** The page chosen with the arrows, for as long as the hits are for the same words. */
  private readonly chosen = linkedSignal<string | undefined, string | null>({
    source: () => this.search.answered(),
    computation: () => null,
  });
  /** The hit that Enter opens. */
  readonly active = computed(() => Math.max(0, this.rows().findIndex(row => row.hit.pageId === this.chosen())));
  readonly quoted = computed(() => quoted(this.search.query()));

  constructor() {
    // While the words are the same, "New page" never moves up: a finger that was on a hit must not land on it.
    afterRenderEffect(() => {
      const above = this.above()?.nativeElement;
      const words = this.search.answered();
      this.rows();
      this.search.isFailed();
      if (!above) return;
      if (words !== this.heldFor) above.style.minHeight = '';
      this.heldFor = words;
      above.style.minHeight = `${above.offsetHeight}px`;
    });
  }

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

  /** What was found can be for everyone who has its page, and nobody has that. Null for a player. */
  private readersOf({ pageId, audience }: AnyJournalSearchHit): JournalAudience | null {
    const page = audienceOfPage(this.index(), pageId);
    return page && audience ? partReaders(page, audience) : null;
  }

  private move(event: KeyboardEvent, step: number): void {
    const last = this.rows().length - 1;
    if (last < 0) return;
    event.preventDefault();
    const { pageId } = this.rows()[Math.min(last, Math.max(0, this.active() + step))].hit;
    this.chosen.set(pageId);
    this.document.getElementById(`journal-hit-${pageId}`)?.scrollIntoView?.({ block: 'nearest' });
  }
}
