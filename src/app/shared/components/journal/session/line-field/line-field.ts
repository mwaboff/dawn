import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';

import { GmJournalIndex } from '../../../../models/journal-api.model';
import { DeliberateTaps } from '../../../../services/deliberate-taps.service';
import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { SaveProblem } from '../../../save-problem/save-problem';
import { EVERYONE, GM_ONLY } from '../../audience/audience-changes';
import { AudienceMark } from '../../audience/audience-mark';
import { readersInSentence } from '../../audience/audience-words';
import { readFirst } from '../../audience/read-first';
import { JournalSharing } from '../../journal-sharing';
import { SharingMessageLine } from '../../sharing-message/sharing-message';
import { JournalSession } from '../journal-session';
import { LineBox } from '../line-box/line-box';
import { isPerhapsShared } from '../line-drafts.service';
import { READERS_CHANGED } from '../line-errors';
import { SessionWriting } from '../session-writing';

/**
 * Where the GM writes the next line of the running session. "Write live for everyone" is there only while the field is
 * empty and stands above it: below are the buttons that send, and a finger that has just sent finds the field.
 */
@Component({
  selector: 'app-journal-line-field',
  imports: [AudienceMark, LineBox, SaveProblem, SharingMessageLine],
  templateUrl: './line-field.html',
  styleUrls: ['./line-field.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-live]': 'writing().isLive()',
    '(focusout)': 'onFocusOut($event)',
    '(document:pointerdown)': 'isPressed = true', '(document:pointerup)': 'onReleased()', '(document:pointercancel)': 'onReleased()',
  },
})
export class LineField {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly taps = inject(DeliberateTaps);

  readonly session = input.required<JournalSession>();
  readonly index = input.required<GmJournalIndex>();
  readonly sharing = input.required<JournalSharing>();
  protected readonly writing = computed(() => this.session().lines);

  private readonly box = viewChild.required(LineBox);
  /** From the box on, not from any button here: what comes with it would push that away under the finger. */
  protected readonly isInUse = signal(false);
  protected isPressed = false;
  private afterClick?: ReturnType<typeof setTimeout>;
  protected readonly isEmpty = computed(() => !this.writing().text().trim());
  protected readonly liveText = computed(() => {
    const writing = this.writing();
    switch (writing.liveState()) {
      case 'live': return 'Live: everyone sees what you type';
      case 'notSent': return `Not sent${writing.liveProblem() ? `: ${writing.liveProblem()}` : ''}. Your text is still here.`;
      case 'ended': return this.endedText();
    }
  });
  private readonly endedText = computed(() => {
    const readers = this.writing().leftWith();
    switch (readers?.kind) {
      case undefined: return 'Players no longer see you type.';
      case 'GM': return 'Players no longer see you type, and this line is hidden. Your text is still here.';
      case 'ALL': return 'Players no longer see you type. “Done” sends them the rest.';
      case 'SOME': return `Players no longer see you type. “Done” sends the rest to ${readersInSentence(readers, this.index().players)} only.`;
    }
  });
  protected readonly refused = computed(() => this.writing().stuck().filter(({ problem }) => problem));
  protected readonly canRetry = computed(() => this.refused().length < this.writing().stuck().length);
  protected readonly problem = computed(() => {
    const stuck = this.writing().stuck();
    if (stuck.length === 0) return null;
    const changed = stuck.filter(({ problem }) => problem === READERS_CHANGED).length;
    if (stuck.length > 1) {
      if (changed === stuck.length) return `Not saved: these ${changed} lines have other readers now.`;
      const why = changed > 0 ? ` ${changed} of them ${changed > 1 ? 'have' : 'has'} other readers now.` : '';
      if (stuck.some(isPerhapsShared)) return `${stuck.length} lines may not have arrived.${why} They are safe on this device.`;
      return `Couldn’t save ${stuck.length} lines.${why} They are kept on this device.`;
    }
    const [line] = stuck;
    if (isPerhapsShared(line)) return 'One line may not have arrived. It is safe on this device.';
    if (changed) return `Not saved: ${READERS_CHANGED}.`;
    return `Couldn’t save a line${line.problem ? `: ${line.problem}` : ''}. It is kept on this device.`;
  });
  /** Who gets the rest is not what the GM thought, and they have to know that before it goes out. */
  private readonly hasToRead = readFirst(() => (this.writing().liveState() === 'ended' ? this.liveText() : null));
  /** What the buttons do has changed right before a tap that was meant for the others. */
  private readonly hasJustChanged = this.taps.watch(() => [this.writing().isLive(), this.isEmpty()].join());

  protected readonly everyone = EVERYONE;
  protected readonly gmOnly = GM_ONLY;
  protected readonly ignoreHeldEnter = ignoreHeldEnter;

  constructor() {
    afterNextRender(() => {
      const { start } = this.session();
      if (start.isJustStarted) this.box().focus();
      start.isJustStarted = false;
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.afterClick));
  }

  protected startLive(event: MouseEvent): void {
    if (this.isMeant(event)) this.write(writing => writing.startLive());
    this.box().focus();
  }

  protected add(to: 'GM' | 'ALL', event: MouseEvent): void {
    if (to === 'GM' ? !isSecondClick(event) : this.isMeant(event)) this.write(writing => writing.add(to));
  }

  protected endLive(event: Event): void {
    if (!this.hasToRead(event)) this.write(writing => writing.endLive(true));
  }

  /** With a keyboard, Enter sends. On a phone it is a new line. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing || event.shiftKey || !this.session().isWide()) return;
    event.preventDefault();
    if (event.repeat) return;
    if (this.writing().isLive()) this.endLive(event);
    else this.write(writing => writing.add(event.ctrlKey || event.metaKey ? 'ALL' : 'GM'));
  }

  /** The box changes with it, not in the next round: on a busy page the next key can be faster, and it belongs to the next line. */
  private write(act: (writing: SessionWriting) => void): void {
    const writing = this.writing();
    act(writing);
    this.box().show(writing.text());
  }

  /** The tap must not take the cursor, and with it a phone's keyboard, from the field. */
  protected keepFocus(event: MouseEvent): void {
    event.preventDefault();
  }

  protected onFocusOut({ relatedTarget }: FocusEvent): void {
    if (!this.isPressed && !this.host.contains(relatedTarget as Node | null)) this.isInUse.set(false);
  }

  /** With the button above the field the lines move, so it goes only after the click that took the cursor away, which comes right after this. */
  protected onReleased(): void {
    this.isPressed = false;
    clearTimeout(this.afterClick);
    this.afterClick = setTimeout(() => {
      if (!this.host.contains(document.activeElement)) this.isInUse.set(false);
    });
  }

  /** For what shows players something. */
  private isMeant(event: MouseEvent): boolean {
    return this.taps.isMeant(event) && !this.hasJustChanged(event);
  }
}
