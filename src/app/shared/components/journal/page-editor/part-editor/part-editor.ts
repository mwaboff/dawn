import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';

import { GmJournalPageSummary, JournalAudience, JournalPlayer } from '../../../../models/journal-api.model';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { Popover } from '../../../popover/popover';
import { AudienceChoice, AudienceOption, AudienceOptionId } from '../../audience/audience-choice/audience-choice';
import { AudienceLabel } from '../../audience/audience-label/audience-label';
import { EVERYONE, GM_ONLY, compareReaders, playersIn, withToggled } from '../../audience/audience-changes';
import { audienceWords, readersInSentence } from '../../audience/audience-words';
import { closedLinkWarnings } from '../../audience/closed-links';
import { partReaders, signOnceSaved } from '../../audience/part-readers';
import { JournalTextarea } from '../../markdown/journal-textarea/journal-textarea';
import { LineRange } from '../../markdown/journal-textarea/markdown-edits';
import { quoted } from '../../quoted';
import { PartForm } from '../page-form';

/** One part of a page: who sees it, its heading and its text. What is chosen here counts with the next save. */
@Component({
  selector: 'app-journal-part-editor',
  imports: [AudienceChoice, AudienceLabel, JournalTextarea, Popover],
  templateUrl: './part-editor.html',
  styleUrls: ['./part-editor.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-hidden]': 'sign()?.readers?.kind === "GM"' },
})
export class PartEditor {
  readonly part = input.required<PartForm>();
  /** Who the page is for, and the part by itself, as the server has it. Null while that is not known. */
  readonly pageAudience = input.required<JournalAudience | null>();
  readonly storedAudience = input.required<JournalAudience | null>();
  readonly players = input.required<readonly JournalPlayer[]>();
  readonly pages = input.required<readonly GmJournalPageSummary[]>();
  readonly canMoveUp = input(false);
  readonly canMoveDown = input(false);
  /** It has the lines that were hidden last, and nothing was changed or sent since. */
  readonly canUndoHiding = input(false);

  readonly changed = output<Partial<Pick<PartForm, 'heading' | 'text'>>>();
  readonly audienceChosen = output<JournalAudience>();
  readonly moved = output<-1 | 1>();
  readonly deleted = output<void>();
  readonly restored = output<void>();
  readonly linesHidden = output<LineRange>();
  readonly hidingUndone = output<void>();

  private readonly box = viewChild(JournalTextarea);
  private readonly more = viewChild<ElementRef<HTMLElement>>('more');
  private readonly undo = viewChild<ElementRef<HTMLElement>>('undo');
  /** What says that the server doesn't hide it yet. */
  readonly hiddenNote = viewChild<ElementRef<HTMLElement>>('hiddenNote');
  readonly isMenuOpen = signal(false);
  readonly isAsking = signal(false);
  readonly ignoreHeldEnter = ignoreHeldEnter;
  readonly quoted = quoted;

  /** Who sees it, or will once the page is saved. */
  readonly sign = computed(() => {
    const [page, part] = [this.pageAudience(), this.storedAudience()];
    return page && part && signOnceSaved(page, { part, chosen: this.part().audience }, this.players());
  });
  private readonly audience = computed(() => this.part().audience ?? this.storedAudience() ?? GM_ONLY);
  readonly readers = computed(() => this.sign()?.readers ?? GM_ONLY);
  readonly ticked = computed(() => playersIn(this.readers(), this.players()));
  readonly options = computed<readonly AudienceOption[]>(() => {
    const [page, part] = [this.pageAudience() ?? GM_ONLY, this.audience()];
    return [
      { id: 'likePage', label: 'Like the page', note: audienceWords(page, this.players()), sign: page, isChosen: part.kind === 'ALL' },
      { id: 'gmOnly', label: page.kind === 'GM' ? 'Always GM only' : 'GM only', sign: GM_ONLY, isChosen: part.kind === 'GM' },
    ];
  });
  /** What the sign above says too early, as long as the server has it otherwise. */
  readonly onceSaved = computed(() => {
    const [page, stored, readers] = [this.pageAudience(), this.storedAudience(), this.readers()];
    if (!this.part().audience || !page || !stored) return null;
    // Lines that were cut out are still where they were, for everybody who sees them there.
    const isCutOut = !this.part().id;
    const { gained, lost } = compareReaders(partReaders(page, stored), readers, this.players());
    if (readers.kind === 'GM') return isCutOut || lost.kind !== 'GM' ? 'Hidden from players once you save.' : null;
    const who = readersInSentence(readers, this.players());
    if (lost.kind !== 'GM') return `Only ${who} can see it once you save.`;
    return gained.kind !== 'GM' ? `${who} can see it once you save.` : null;
  });
  readonly linkWarnings = computed(() =>
    closedLinkWarnings([{ text: this.part().text, readers: this.readers() }], this.pages(), this.players(), 'here'));
  readonly name = computed(() => this.part().heading.trim());

  choose(option: AudienceOptionId): void {
    this.isAsking.set(false);
    this.audienceChosen.emit(option === 'gmOnly' ? GM_ONLY : EVERYONE);
  }

  toggle(userId: number): void {
    this.audienceChosen.emit(withToggled(this.audience(), this.readers(), this.players(), userId));
  }

  focusText(): void {
    this.box()?.focus();
  }

  /** The button that was pressed last is gone, or stands somewhere else. */
  focusControl(): void {
    (this.undo() ?? this.more())?.nativeElement.focus();
  }

  move(by: -1 | 1): void {
    this.isMenuOpen.set(false);
    this.moved.emit(by);
  }

  delete(): void {
    this.isMenuOpen.set(false);
    this.deleted.emit();
  }
}
