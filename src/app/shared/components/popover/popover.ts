import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, output, viewChild } from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, ConnectedPosition, ScrollDispatcher, ViewportRuler } from '@angular/cdk/overlay';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { merge } from 'rxjs';

import { EscapeStack } from '../../services/escape-stack.service';
import { keyboardHeight } from '../../utils/keyboard-height.utils';

const BELOW_OR_ABOVE: ConnectedPosition[] = (['start', 'end'] as const).flatMap(side => [
  { originX: side, originY: 'bottom', overlayX: side, overlayY: 'top' },
  { originX: side, originY: 'top', overlayX: side, overlayY: 'bottom' },
]);
/** Without an offset: the overlay would move with a transform, and take the sheet of a phone along. */
const BESIDE: ConnectedPosition[] = [
  { originX: 'end', originY: 'center', overlayX: 'start', overlayY: 'center' },
  { originX: 'start', originY: 'center', overlayX: 'end', overlayY: 'center' },
];

/** Ids must be unique in the document. */
let nextTitleId = 0;

/**
 * A small window beside the button that opened it, with the page behind it still usable. On phones it is a
 * sheet at the bottom of the screen, in front of the dimmed page. The host decides when it is there:
 *
 * @example
 * <button #opener (click)="open.set(!open())">Third Toll</button>
 * @if (open()) {
 *   <app-popover title="Third Toll" [origin]="opener" (closed)="open.set(false)">…</app-popover>
 * }
 *
 * Opening it moves the focus to its first control, or to the one marked `cdkFocusInitial`, or with `startAtTitle`
 * to the title. Closing it
 * gives the focus back to its button, unless the user has gone on to something else. For another button,
 * build it anew (`@for` with `track`), so that nothing of the last one stays in it.
 */
@Component({
  selector: 'app-popover',
  imports: [CdkConnectedOverlay, CdkTrapFocus],
  templateUrl: './popover.html',
  styleUrl: './popover.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Popover {
  readonly title = input.required<string>();
  /** The button it belongs to. */
  readonly origin = input.required<HTMLElement>();
  /** For a list with buttons in its rows. */
  readonly wide = input(false);
  /** As high as there is room for, the whole screen on phones. The content gets that height and scrolls itself. */
  readonly tall = input(false);
  /** Focus the title first, where focusing the first field would bring up a keyboard over the content. */
  readonly startAtTitle = input(false);
  /** Turn off while it holds a form, so that a click beside it doesn't drop what was typed. */
  readonly closeOnOutsideClick = input(true);

  /** The page behind is dimmed and can't be used, not only on phones: for a window with something in it that a click there would lose. */
  readonly coversPage = input(false);

  /** It may stand beside its button, where all of it has room neither below nor above. */
  readonly canStandBeside = input(false);

  /** On phones it leaves so much of the top of the screen in sight, in px, if it can: for whatever it is about. */
  readonly roomAbove = input(0);

  /** The user wants it gone: Escape, "Close" or a click elsewhere, which comes with what was clicked. */
  readonly closed = output<EventTarget | void>();

  protected readonly titleId = `popover-title-${nextTitleId++}`;
  protected readonly positions = computed(() => (this.canStandBeside() ? [...BELOW_OR_ABOVE, ...BESIDE] : BELOW_OR_ABOVE));

  /** A sheet stands on a phone's keyboard, not behind it. */
  protected readonly keyboard = keyboardHeight();
  /** Beside its button a tablet's keyboard could cover it, so it stands on the keyboard then, on the side where the button isn't. */
  protected readonly dock = computed(() => {
    if (this.keyboard() === 0 || !this.coversPage()) return null;
    const { left, width } = this.origin().getBoundingClientRect();
    return left + width / 2 < window.innerWidth / 2 ? 'right' : 'left';
  });
  private readonly injector = inject(Injector);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly trap = viewChild(CdkTrapFocus);
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');
  /** How far down the content was last scrolled. */
  protected scrollPlace = 0;

  constructor() {
    this.focusContent();
    this.keepScrollPlace();
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(inject(EscapeStack).addWindow(() => this.closed.emit()));
    destroyRef.onDestroy(() => {
      const focused = document.activeElement;
      const isUnclaimed = !focused || focused === document.body || this.panel()?.nativeElement.contains(focused);
      if (isUnclaimed) this.origin().focus();
    });
  }

  /** Also for a host that replaces the content while it is open. */
  focusContent(): void {
    afterNextRender(() => {
      if (!this.trap()?.focusTrap.focusInitialElement()) this.panel()?.nativeElement.focus();
    }, { injector: this.injector });
  }

  /**
   * When the page scrolls or changes size, the overlay measures the window again at its full height, which
   * throws the content back to the top.
   */
  private keepScrollPlace(): void {
    const scrolls = inject(ScrollDispatcher);
    const viewport = inject(ViewportRuler);
    const destroyRef = inject(DestroyRef);
    // Only now, so that the overlay has measured by the time this hears of the same change.
    afterNextRender(() => {
      merge(scrolls.scrolled(0), viewport.change()).pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
        const body = this.body()?.nativeElement;
        if (body) body.scrollTop = this.scrollPlace;
      });
    });
  }

  /** The dimmed page takes the tap, so that nothing on it is pressed by accident. */
  protected onShadeClick(): void {
    if (this.closeOnOutsideClick()) this.closed.emit();
  }

  /** The button itself is left to the host, which would otherwise open again what was just closed. */
  protected onOutsideClick(event: MouseEvent): void {
    const isOnOrigin = event.target instanceof Node && this.origin().contains(event.target);
    // The buttons at the side of a mouse, which are the browser's Back and Forward.
    if (event.button > 2) return;
    if (this.closeOnOutsideClick() && !isOnOrigin) this.closed.emit(event.target ?? undefined);
  }
}
