import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';

import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { SaveProblem } from '../../../save-problem/save-problem';
import { EVERYONE, GM_ONLY } from '../../audience/audience-changes';
import { AudienceMark } from '../../audience/audience-mark';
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
      case 'hidden': return 'No longer live: the line is hidden. Your text is still here.';
      case 'ended': return 'No longer live. Everyone gets the rest with “Done”.';
    }
  });
  protected readonly problem = computed(() => {
    const stuck = this.writing().stuck();
    if (stuck.length === 0) return null;
    if (stuck.length > 1) return `Couldn’t save ${stuck.length} lines. They are kept on this device.`;
    const [line] = stuck;
    if (isPerhapsShared(line)) return 'No answer for a line. Everyone may have it already. It is kept on this device.';
    return `Couldn’t save a line${line.problem ? `: ${line.problem}` : ''}. It is kept on this device.`;
  });
  /** Who gets the text is not what the GM thought, and they have to know that before it goes out. */
  private readonly isUnread = readFirst(() => {
    const [writing, isEnded] = [this.writing(), ['hidden', 'ended'].includes(this.writing().liveState())];
    if (writing.isLive() && isEnded) return this.liveText();
    return writing.stuck().some(({ problem }) => problem === READERS_CHANGED) ? this.problem() : null;
  });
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

  protected endLive(): void {
    if (!this.isUnread()) this.writing().endLive(true);
  }

  protected retry(): void {
    if (!this.isUnread()) this.writing().retry();
  }

  /** With a keyboard, Enter sends. On a phone it is a new line. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing || event.shiftKey || !this.session().isWide()) return;
    event.preventDefault();
    if (event.repeat) return;
    if (this.writing().isLive()) this.endLive();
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
