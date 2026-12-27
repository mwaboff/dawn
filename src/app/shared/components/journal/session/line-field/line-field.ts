import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';

import { GmJournalIndex } from '../../../../models/journal-api.model';
import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { SaveProblem } from '../../../save-problem/save-problem';
import { EVERYONE, GM_ONLY } from '../../audience/audience-changes';
import { AudienceMark } from '../../audience/audience-mark';
import { readersInSentence } from '../../audience/audience-words';
import { DeliberateTaps } from '../../audience/deliberate-taps';
import { readFirst } from '../../audience/read-first';
import { JournalSharing } from '../../journal-sharing';
import { SharingMessageLine } from '../../sharing-message/sharing-message';
import { JournalSession } from '../journal-session';
import { LineBox } from '../line-box/line-box';
import { isPerhapsShared } from '../line-drafts.service';
import { READERS_CHANGED } from '../line-errors';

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
    '(focusin)': 'isInUse.set(true)',
    '(focusout)': 'onFocusOut($event)',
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
  protected readonly isInUse = signal(false);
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
      case undefined: return 'No longer live. Checking who sees this line now.';
      case 'GM': return 'No longer live: the line is hidden. Your text is still here.';
      case 'ALL': return 'No longer live. Everyone gets the rest with “Done”.';
      case 'SOME': return `No longer live: only ${readersInSentence(readers, this.index().players)} can see this line. They get the rest with “Done”.`;
    }
  });
  protected readonly refused = computed(() => this.writing().stuck().filter(({ problem }) => problem));
  protected readonly canRetry = computed(() => this.refused().length < this.writing().stuck().length);
  protected readonly problem = computed(() => {
    const stuck = this.writing().stuck();
    if (stuck.length === 0) return null;
    const changed = stuck.filter(({ problem }) => problem === READERS_CHANGED).length;
    if (stuck.length > 1) {
      const why = changed === 0 ? '.' : changed === stuck.length ? ': who can see them has changed.' : `. Who can see ${changed} of them has changed.`;
      return `Couldn’t save ${stuck.length} lines${why} They are kept on this device.`;
    }
    const [line] = stuck;
    if (isPerhapsShared(line)) return 'No answer for a line. Everyone may have it already. It is kept on this device.';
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
  }

  protected startLive(event: MouseEvent): void {
    if (this.isMeant(event)) this.writing().startLive();
    this.box().focus();
  }

  protected add(to: 'GM' | 'ALL', event: MouseEvent): void {
    if (to === 'GM' ? !isSecondClick(event) : this.isMeant(event)) this.writing().add(to);
  }

  protected endLive(event: Event): void {
    if (!this.hasToRead(event)) this.writing().endLive(true);
  }

  /** With a keyboard, Enter sends. On a phone it is a new line. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing || event.shiftKey || !this.session().isWide()) return;
    event.preventDefault();
    if (event.repeat) return;
    if (this.writing().isLive()) this.endLive(event);
    else this.writing().add(event.ctrlKey || event.metaKey ? 'ALL' : 'GM');
  }

  /** The tap must not take the cursor, and with it a phone's keyboard, from the field. */
  protected keepFocus(event: MouseEvent): void {
    event.preventDefault();
  }

  protected onFocusOut({ relatedTarget }: FocusEvent): void {
    if (!this.host.contains(relatedTarget as Node | null)) this.isInUse.set(false);
  }

  /** For what shows players something. */
  private isMeant(event: MouseEvent): boolean {
    const isSecond = isSecondClick(event);
    return !isSecond && !this.taps.isHasty(event) && !this.hasJustChanged(event);
  }
}
