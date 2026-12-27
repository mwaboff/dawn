import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';

import { GmJournalPageSummary, JournalAudience, JournalPlayer } from '../../../../models/journal-api.model';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { Popover } from '../../../popover/popover';
import { AudienceChoice, AudienceOption, AudienceOptionId } from '../../audience/audience-choice/audience-choice';
import { audienceOptions, likePageWhenOpened } from '../../audience/audience-options';
import { AudienceLabel } from '../../audience/audience-label/audience-label';
import { EVERYONE, GM_ONLY, compareReaders, isFor, playersIn, withToggled } from '../../audience/audience-changes';
import { readersInSentence } from '../../audience/audience-words';
import { closedLinkWarnings } from '../../audience/closed-links';
import { PartSign, readersOnceSaved } from '../../audience/part-readers';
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
  /** `givenTo` is a player who was ticked now and can't read it yet. */
  readonly audienceChosen = output<{ audience: JournalAudience; givenTo?: number }>();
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
    return readersOnceSaved(page, planned, this.part().givenTo);
  });
  readonly ticked = computed(() => playersIn(this.readers(), this.players()));
  readonly options = computed<readonly AudienceOption[]>(() => {
    const [audience, hasLikePage] = [this.planned() ?? undefined, this.hasLikePage()];
    const options = audienceOptions({ audience, readers: audience && this.readers(), page: { kind: 'PLACE', audience: this.pageAudience() ?? GM_ONLY }, players: this.players(), hasLikePage });
    // It gives nobody the page, so it can't promise everyone.
    return hasLikePage ? options.filter(({ id }) => id !== 'everyone') : options;
  });
  private readonly hasLikePage = likePageWhenOpened(this.pageAudience, this.isAsking);
  /** What was chosen here and is not true yet, and whether somebody gets to see more with it. */
  readonly onceSaved = computed(() => {
    const [audience, sign, readers, players] = [this.part().audience, this.sign(), this.readers(), this.players()];
    if (!audience || !sign || !this.storedAudience()) return null;
    const waiting = audience.kind === 'SOME' ? compareReaders(readers, audience, players).gained : GM_ONLY;
    const sentences = [
      this.changeOnceSaved(audience, sign),
      waiting.kind === 'GM' ? null : `${readersInSentence(waiting, players)} will see it once they have the page.`,
    ].filter(sentence => sentence !== null);
    const isGiven = compareReaders((!sign.unsure && sign.readers) || GM_ONLY, readers, players).gained.kind !== 'GM';
    return sentences.length > 0 ? { text: sentences.join(' '), isGiven } : null;
  });
  readonly warnings = computed(() => [
    ...this.box()?.notLinks() ?? [],
    ...closedLinkWarnings([{ text: this.part().text, readers: this.readers() }], this.pages(), this.players(), 'here'),
  ]);
  readonly name = computed(() => this.part().heading.trim());

  choose(option: AudienceOptionId): void {
    this.isAsking.set(false);
    this.audienceChosen.emit({ audience: option === 'gmOnly' ? GM_ONLY : EVERYONE });
  }

  toggle(userId: number): void {
    const sign = this.sign();
    const canRead = !sign?.unsure && sign?.readers && isFor(sign.readers, userId);
    const isAdded = !this.ticked().includes(userId);
    this.audienceChosen.emit({
      audience: withToggled(this.planned() ?? GM_ONLY, this.readers(), this.players(), userId), givenTo: isAdded && !canRead ? userId : undefined,
    });
  }

  private changeOnceSaved(audience: JournalAudience, sign: PartSign): string | null {
    const [{ id, cutFrom }, stored, readers, players] = [this.part(), this.storedAudience(), this.readers(), this.players()];
    const isPageHidden = this.pageAudience()?.kind === 'GM';
    if (audience.kind !== 'ALL' && this.ticked().length === 0) {
      if (cutFrom || this.canUndoHiding() || sign.unsure || sign.readers?.kind !== 'GM') return 'Hidden from players once you save.';
      return audience.kind === 'GM' && isPageHidden && !(id && stored?.kind === 'GM') ? 'Always GM only once you save.' : null;
    }
    if (audience.kind === 'ALL' && isPageHidden) return stored?.kind === 'ALL' && !sign.unsure ? null : 'Like the page once you save.';
    const who = readersInSentence(readers, players);
    const { gained, lost } = compareReaders(sign.readers ?? EVERYONE, readers, players);
    if (readers.kind === 'SOME' && (sign.unsure || lost.kind !== 'GM')) return `Only ${who} can see it once you save.`;
    return sign.unsure || gained.kind !== 'GM' ? `${who} can see it once you save.` : null;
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
