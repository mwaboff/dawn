import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';

import { JournalPageRef, JournalPinSign } from '../../../../models/journal-api.model';
import { DeliberateTaps } from '../../../../services/deliberate-taps.service';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { focusAfterRender } from '../../../../utils/focus.utils';
import { Popover } from '../../../popover/popover';
import { readFirst } from '../../audience/read-first';
import { findPages } from '../../markdown/journal-textarea/journal-text-editing';
import { quoted } from '../../quoted';
import { SharingMessageLine } from '../../sharing-message/sharing-message';
import { NewPinReaders } from '../new-pin-readers/new-pin-readers';
import { PIN_SIGNS, PinSign } from '../pin-sign/pin-sign';
import { PinWho } from '../pin-who/pin-who';
import { PinWriting } from '../pin-writing';
import { WrittenPin } from '../written-pin';

const MOST_HITS = 3;
/** Of the title above the map and the spot in it, in px, for a sheet that covers the rest of a phone's screen. */
const ROOM_FOR_SPOT = 180;

/**
 * The window in which a GM writes a pin. On a phone it leaves the pin's spot on the map in sight. A new one isn't
 * closed by a click beside it, because that may be the second tap of two on the spot.
 */
@Component({
  selector: 'app-journal-pin-form',
  imports: [NewPinReaders, PinSign, PinWho, Popover, SharingMessageLine],
  templateUrl: './pin-form.html',
  styleUrls: ['./pin-form.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PinForm {
  private readonly taps = inject(DeliberateTaps);
  private readonly injector = inject(Injector);

  readonly writing = input.required<PinWriting>();
  readonly written = input.required<WrittenPin>();
  /** The pin on the map. */
  readonly origin = input.required<HTMLElement>();
  /** From where on down the screen it covers the map, alone or with the keyboard, in px. Null where it stands beside its pin. */
  readonly topChanged = output<number | null>();

  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  protected readonly quoted = quoted;
  protected readonly signs = Object.entries(PIN_SIGNS).map(([id, { name }]) => ({ id: id as JournalPinSign, name }));
  private readonly label = viewChild.required<ElementRef<HTMLInputElement>>('label');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly finder = viewChild<ElementRef<HTMLElement>>('finder');
  private readonly unlinker = viewChild<ElementRef<HTMLElement>>('unlinker');
  private readonly deleter = viewChild<ElementRef<HTMLElement>>('deleter');
  private readonly keeper = viewChild<ElementRef<HTMLElement>>('keeper');
  private readonly confirmer = viewChild<ElementRef<HTMLElement>>('confirmer');
  /** What had the focus before the question whether to discard. */
  private focused: HTMLElement | null = null;

  protected readonly pin = computed(() => {
    const id = this.written().id();
    return id ? this.writing().stored(id) : undefined;
  });
  protected readonly wanted = signal('');
  protected readonly isFinding = signal(false);
  protected readonly roomAbove = computed(() => (this.isFinding() ? 0 : ROOM_FOR_SPOT));
  protected readonly hits = computed<readonly JournalPageRef[]>(() => {
    const { index, map } = this.writing();
    if (!this.wanted().trim()) return [];
    const pages = (index()?.pages ?? []).filter(({ id }) => id !== map()?.id);
    return findPages(pages, this.wanted()).slice(0, MOST_HITS).map(({ id }) => pages.find(page => page.id === id)!);
  });
  private readonly hasToRead = readFirst(() => (this.written().mustLook() ? this.written().problem() : null));

  constructor() {
    afterNextRender(() => {
      const panel = this.body().nativeElement.closest<HTMLElement>('.popover');
      if (panel) this.watchTop(panel);
    });
  }

  /** At once, so that a phone brings up its keyboard with the tap that has placed the pin. */
  focus(): void {
    this.label().nativeElement.focus();
  }

  protected find(words: string): void {
    this.wanted.set(words);
  }

  protected leadTo({ id, kind, title }: JournalPageRef): void {
    this.written().link.set({ id, kind, title });
    this.wanted.set('');
    this.isFinding.set(false);
    focusAfterRender(this.unlinker, this.injector);
  }

  protected leadNowhere(event: MouseEvent): void {
    if (!this.taps.isMeant(event)) return;
    this.written().link.set(null);
    // A finger would get a keyboard that it didn't ask for.
    if ((event as PointerEvent).pointerType !== 'touch') focusAfterRender(this.finder, this.injector);
  }

  protected done(event: Event): void {
    if (event instanceof MouseEvent && !this.taps.isMeant(event)) return;
    if (this.writing().canSave() && !this.hasToRead(event)) this.writing().save();
  }

  protected onEnter(event: Event): void {
    event.preventDefault();
    const { repeat, isComposing } = event as KeyboardEvent;
    if (!repeat && !isComposing) this.done(event);
  }

  protected ask(question: 'delete' | 'discard'): void {
    this.focused = question === 'discard' ? document.activeElement as HTMLElement | null : null;
    this.written().asking.set(question);
    // Text is not lost with one more press of a key.
    focusAfterRender(question === 'delete' ? this.confirmer : this.keeper, this.injector);
  }

  protected keep(): void {
    this.written().keep();
    // The buttons in the foot are new ones now.
    if (this.focused?.closest('.popover')) this.focused.focus();
    else focusAfterRender(() => this.deleter() ?? this.label(), this.injector);
  }

  protected confirm(event: MouseEvent): void {
    if (!this.taps.isMeant(event)) return;
    if (this.written().asking() === 'delete') this.writing().delete();
    else this.writing().close();
  }

  protected cancel(): void {
    if (!this.written().isSaving()) this.writing().close();
  }

  /** "Close", Escape and the browser's Back, which can all be an accident. */
  protected close(): void {
    const written = this.written();
    if (written.isSaving()) return;
    if (written.asking()) this.keep();
    else if (written.isChanged()) this.ask('discard');
    else this.cancel();
  }

  /** Looks at every frame, because nothing tells when a window that hangs at the bottom moves with the keyboard. */
  private watchTop(panel: HTMLElement): void {
    let before: number | null | undefined;
    const look = () => {
      if (!panel.isConnected) return;
      const { top, bottom, width } = panel.getBoundingClientRect();
      const isFixed = getComputedStyle(panel).position === 'fixed';
      const now = isFixed ? Math.round(width < innerWidth ? bottom : top) : null;
      if (now !== before) this.topChanged.emit(now);
      before = now;
      requestAnimationFrame(look);
    };
    look();
  }
}
