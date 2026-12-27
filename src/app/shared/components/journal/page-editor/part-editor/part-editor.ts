import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';

import { GmJournalPageSummary, JournalAudience, JournalPlayer } from '../../../../models/journal-api.model';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { Popover } from '../../../popover/popover';
import { AudienceChoice, AudienceOption, AudienceOptionId } from '../../audience/audience-choice/audience-choice';
import { AudienceLabel } from '../../audience/audience-label/audience-label';
import { EVERYONE, GM_ONLY, compareReaders, playersIn, withToggled } from '../../audience/audience-changes';
import { audienceWords, readersInSentence } from '../../audience/audience-words';
import { closedLinkWarnings } from '../../audience/closed-links';
import { PartSign, partReaders, readersOnceSaved } from '../../audience/part-readers';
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
  /** Who sees it now. Null while that isn't loaded. */
  readonly sign = input.required<PartSign | null>();
  /** Who the page is for, and the part by itself, as the server has it. Null while that isn't loaded. */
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

  /** Who sees it once it is saved: as chosen here, or else as it is. Null if neither is known. */
  private readonly planned = computed<JournalAudience | null>(() => this.part().audience ?? (this.sign()?.unsure ? null : this.storedAudience()));
  readonly readers = computed<JournalAudience>(() => {
    const [page, planned] = [this.pageAudience(), this.planned()];
    if (!planned || !page) return GM_ONLY;
    return this.part().audience ? readersOnceSaved(page, planned) : partReaders(page, planned);
  });
  readonly ticked = computed(() => playersIn(this.readers(), this.players()));
  readonly options = computed<readonly AudienceOption[]>(() => {
    const [page, planned] = [this.pageAudience() ?? GM_ONLY, this.planned()];
    return [
      { id: 'likePage', label: 'Like the page', note: audienceWords(page, this.players()), sign: page, isChosen: planned?.kind === 'ALL' },
      { id: 'gmOnly', label: 'Always GM only', sign: GM_ONLY, isChosen: planned?.kind === 'GM' },
    ];
  });
  /** What was chosen here and is not true yet. */
  readonly onceSaved = computed(() => {
    const [{ id, audience, cutFrom }, sign, stored, readers] = [this.part(), this.sign(), this.storedAudience(), this.readers()];
    if (!audience || !sign || !stored) return null;
    const isPageHidden = this.pageAudience()?.kind === 'GM';
    if (readers.kind !== 'ALL' && this.ticked().length === 0 && audience.kind !== 'ALL') {
      if (cutFrom || this.canUndoHiding() || sign.unsure || sign.readers?.kind !== 'GM') return 'Hidden from players once you save.';
      return isPageHidden && !(id && stored.kind === 'GM') ? 'Always GM only once you save.' : null;
    }
    if (audience.kind === 'ALL' && isPageHidden) return stored.kind === 'ALL' && !sign.unsure ? null : 'Like the page once you save.';
    const who = readersInSentence(readers, this.players());
    const { gained, lost } = compareReaders(sign.readers ?? EVERYONE, readers, this.players());
    if (readers.kind === 'SOME' && (sign.unsure || lost.kind !== 'GM')) return `Only ${who} can see it once you save.`;
    if (sign.unsure) return `${who} can see it once you save.`;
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
    this.audienceChosen.emit(withToggled(this.planned() ?? GM_ONLY, this.readers(), this.players(), userId));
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
