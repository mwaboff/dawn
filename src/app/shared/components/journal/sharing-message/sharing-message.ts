import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, booleanAttribute, computed, effect, inject, input, signal, untracked } from '@angular/core';

import { DeliberateTaps } from '../../../services/deliberate-taps.service';
import { ignoreHeldEnter } from '../../../utils/double-click.utils';
import { JournalSharing } from '../journal-sharing';

const SHOWN_MS = 6000;
/** For a message that is longer than one can read in that time. */
const MS_PER_LETTER = 60;

/** Says who can see something now, with "Undo". It goes by itself, but not from under the finger or the focus, and not if it offers something. */
@Component({
  selector: 'app-journal-sharing-message',
  template: `
    @if (shown(); as message) {
      <div class="message journal-settles">
        <p>{{ text() }}</p>
        @if (message.stays === 'notKnown') {
          <button type="button" class="journal-link" (click)="sharing().check()">Try again</button>
        } @else if (message.undo) {
          <button type="button" class="journal-link" (click)="undo($event)">Undo</button>
        } @else if (message.offer) {
          <button type="button" class="journal-link" (keydown)="ignoreHeldEnter($event)" (click)="share($event)">Share with everyone</button>
        }
      </div>
    }
  `,
  styleUrls: ['./sharing-message.css', '../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Always there, so that what appears in it is read out.
  host: {
    role: 'status',
    '[class.in-front]': 'isInFront()', '[class.on-map]': 'isOnMap()', '[class.in-field]': 'isInField()',
    '(mouseenter)': 'isHeld.set(true)', '(mouseleave)': 'isHeld.set(false)', '(focusin)': 'isHeld.set(true)', '(focusout)': 'isHeld.set(false)',
  },
})
export class SharingMessageLine implements OnInit, OnDestroy {
  private readonly taps = inject(DeliberateTaps);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly sharing = input.required<JournalSharing>();
  /** Inside a small window, it lies over the screen. */
  readonly isInFront = input(false, { transform: booleanAttribute });
  /** Among the other lines on the lower edge of a map, whose buttons stand below that. */
  readonly isOnMap = input(false, { transform: booleanAttribute });
  /** In the flow, above a field that it must not cover. */
  readonly isInField = input(false, { transform: booleanAttribute });
  /** Then the signs in the editor say what is not known, and the line would lie over its buttons. */
  readonly isWriting = input(false);

  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  readonly isHeld = signal(false);
  private readonly isInView = computed(() => !this.isInFront() && !this.isOnMap());
  /** The window in front shows it, not what lies behind that. What a message offers can be chosen in the window itself. */
  readonly shown = computed(() => {
    const message = this.sharing().message();
    if ((this.sharing().windows().at(-1) ?? null) !== (this.isInView() ? null : this)) return null;
    const isSaidThere = (this.isWriting() && message?.stays === 'notKnown') || (this.isInFront() && message?.offer);
    return isSaidThere ? null : message;
  });
  /** The window has a place of its own for the warnings. */
  readonly text = computed(() => {
    const message = this.shown();
    return message && [message.text, ...(this.isInFront() ? [] : message.warnings ?? [])].join(' ');
  });

  /** The button has come up where a tap was meant for something else. */
  private readonly hasJustCome = this.taps.watch(() => this.shown()?.offer);

  constructor() {
    effect(() => {
      if (this.shown() && this.isInFront()) this.keepBesideWindow();
    });
    effect(onCleanup => {
      const message = this.shown();
      if (!message || message.stays || message.offer || this.isHeld()) return;
      // The warnings may lie below what the window shows of itself. They come up here once it is closed.
      if (this.isInFront() && message.warnings?.length) return;
      const timer = setTimeout(() => untracked(() => this.sharing().message.set(null)), Math.max(SHOWN_MS, this.text()!.length * MS_PER_LETTER));
      onCleanup(() => clearTimeout(timer));
    });
  }

  ngOnInit(): void {
    if (!this.isInView()) this.sharing().windows.update(windows => [...windows, this]);
  }

  ngOnDestroy(): void {
    if (!this.isInView()) this.sharing().windows.update(windows => windows.filter(other => other !== this));
  }

  /** "Undo" must not come up over the players in the window, where the next tap goes. */
  private keepBesideWindow(): void {
    const around = this.host.closest('.popover')?.getBoundingClientRect();
    if (!around) return;
    const isRoomierBefore = around.left > innerWidth - around.right;
    this.host.style.setProperty('--before', isRoomierBefore ? '12px' : `${around.right + 12}px`);
    this.host.style.setProperty('--after', isRoomierBefore ? `${innerWidth - around.left + 12}px` : '12px');
  }

  undo(event: MouseEvent): void {
    if (this.taps.isMeant(event)) this.sharing().undo();
  }

  share(event: MouseEvent): void {
    if (this.taps.isMeant(event) && !this.hasJustCome(event)) this.sharing().shareOffered();
  }
}
