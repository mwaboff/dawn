import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';

import { GmJournalPageSummary, JournalAudience, JournalPlayer } from '../../../../models/journal-api.model';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { Popover } from '../../../popover/popover';
import { AudienceChoice, AudienceOption, AudienceOptionId } from '../../audience/audience-choice/audience-choice';
import { audienceOptions, samePageWhenOpened } from '../../audience/audience-options';
import { AudienceLabel } from '../../audience/audience-label/audience-label';
import { EVERYONE, GM_ONLY, compareReaders, isFor, isSameAudience, playersIn, withToggled } from '../../audience/audience-changes';
import { readersInSentence } from '../../audience/audience-words';
import { closedLinkWarnings } from '../../audience/closed-links';
import { PartSign, readersOnceSaved, signOnceSaved } from '../../audience/part-readers';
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
  /** Says who sees it, also that lines aren't hidden before they are saved. */
  readonly top = viewChild<ElementRef<HTMLElement>>('top');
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
    const [audience, hasSamePage] = [this.planned() ?? undefined, this.hasSamePage()];
    const options = audienceOptions({ audience, readers: audience && this.readers(), page: { kind: 'PLACE', audience: this.pageAudience() ?? GM_ONLY }, players: this.players(), hasSamePage });
    // It gives nobody the page, so it can't promise everyone.
    return hasSamePage ? options.filter(({ id }) => id !== 'everyone') : options;
  });
  private readonly hasSamePage = samePageWhenOpened(this.pageAudience, this.isAsking);
  /** What was chosen here, if it isn't true yet. */
  private readonly onceSaved = computed<PartSign | null>(() => {
    const [{ audience, givenTo, cutFrom }, sign, page] = [this.part(), this.sign(), this.pageAudience()];
    if (!audience || !sign || !page || !this.storedAudience()) return null;
    const planned = signOnceSaved({ kind: 'PLACE', audience: page }, audience, givenTo, this.players());
    const isToHide = audience.kind !== 'ALL' && this.ticked().length === 0 && (cutFrom !== undefined || this.canUndoHiding());
    const isSame = sign.readers && planned.readers && isSameAudience(sign.readers, planned.readers) && sign.words === planned.words;
    return isToHide || !isSame ? planned : null;
  });
  /** One statement about who sees it. While it isn't known who does, what was chosen doesn't stand in its place. */
  readonly shownSign = computed(() => {
    const [sign, onceSaved] = [this.sign(), this.onceSaved()];
    return onceSaved && !sign?.unsure ? { sign: onceSaved, isOnceSaved: true } : sign && { sign, isOnceSaved: false };
  });
  /** What the sign can't say. */
  readonly notes = computed(() => {
    const [{ audience }, sign, onceSaved, players] = [this.part(), this.sign(), this.onceSaved(), this.players()];
    const waiting = audience?.kind === 'SOME' ? compareReaders(this.readers(), audience, players).gained : GM_ONLY;
    return [
      sign?.unsure === 'notKnown' && onceSaved ? `${onceSaved.words} once you save.` : null,
      sign && waiting.kind !== 'GM' ? `${readersInSentence(waiting, players)} will see it once they have the page.` : null,
      this.box()?.hasNothingToHide() ? 'This row is empty. Put the cursor in the line you want to hide.' : null,
    ].filter(note => note !== null);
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
