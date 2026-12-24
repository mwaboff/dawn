import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, inject, input, output, viewChild } from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, ConnectedPosition } from '@angular/cdk/overlay';

/** Ids must be unique in the document. */
let nextTitleId = 0;

/**
 * A small window beside the button that opened it, and a sheet at the bottom of the screen on phones.
 * The page behind it stays usable. The host decides when it is there:
 *
 * @example
 * <button #opener (click)="open.set(!open())">Third Toll</button>
 * @if (open()) {
 *   <app-popover title="Third Toll" [origin]="opener" (closed)="open.set(false)">…</app-popover>
 * }
 *
 * Opening it moves the focus to its first control, or to the one marked `cdkFocusInitial`. Closing it
 * gives the focus back, unless the user has gone on to something else.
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
  /** Turn off while it holds a form, so that a click beside it doesn't drop what was typed. */
  readonly closeOnOutsideClick = input(true);

  /** The user wants it gone: Escape, "Close" or a click elsewhere. */
  readonly closed = output<void>();

  protected readonly titleId = `popover-title-${nextTitleId++}`;
  protected readonly positions: ConnectedPosition[] = (['start', 'end'] as const).flatMap(side => [
    { originX: side, originY: 'bottom', overlayX: side, overlayY: 'top' },
    { originX: side, originY: 'top', overlayX: side, overlayY: 'bottom' },
  ]);

  private readonly injector = inject(Injector);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly trap = viewChild(CdkTrapFocus);

  constructor() {
    const opener = document.activeElement;
    this.focusContent();
    inject(DestroyRef).onDestroy(() => {
      const focused = document.activeElement;
      const isUnclaimed = !focused || focused === document.body || this.panel()?.nativeElement.contains(focused);
      if (isUnclaimed && opener instanceof HTMLElement) opener.focus();
    });
  }

  /** Also for a host that replaces the content while it is open. */
  focusContent(): void {
    afterNextRender(() => {
      if (!this.trap()?.focusTrap.focusInitialElement()) this.panel()?.nativeElement.focus();
    }, { injector: this.injector });
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    this.closed.emit();
  }

  /** The button itself is left to the host, which would otherwise open again what was just closed. */
  protected onOutsideClick(event: MouseEvent): void {
    const isOnOrigin = event.target instanceof Node && this.origin().contains(event.target);
    if (this.closeOnOutsideClick() && !isOnOrigin) this.closed.emit();
  }
}
