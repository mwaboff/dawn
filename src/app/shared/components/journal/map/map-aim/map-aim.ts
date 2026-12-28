import { ChangeDetectionStrategy, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';

import { JournalPoint } from '../../../../models/journal-api.model';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { ZoomArea } from '../../picture/zoom-area/zoom-area';

/** Of an arrow key, and with Shift, in px. */
const STEP_PX = 40;
const SMALL_STEP_PX = 6;
/** The map moves along before the cross gets closer to an edge. */
const MARGIN_PX = 60;

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * The map by keyboard: a cross that the arrows move, and that points where it is. It lies on the sheet and is seen
 * only with the focus. The host says what the keys do, in an element with the ID `journal-map-keys`.
 */
@Component({
  selector: 'app-journal-map-aim',
  template: `
    <button #cross type="button" [attr.aria-label]="placing() ? 'Set the pin here' : canPoint() ? 'Point at the map' : 'Move the map'" aria-describedby="journal-map-keys" (focus)="start()" (keydown)="onKey($event)" (click)="point()">
      <svg viewBox="0 0 44 44" aria-hidden="true"><path d="M22 2v14M22 28v14M2 22h14M28 22h14" /><circle cx="22" cy="22" r="2" /></svg>
    </button>
  `,
  styles: `
    :host { position: absolute; z-index: 4; width: 44px; height: 44px; margin: -22px; pointer-events: none; }
    button { display: block; width: 100%; height: 100%; border-radius: 50%; opacity: 0; }
    button:focus-visible { opacity: 1; outline: none; }
    svg { display: block; fill: var(--color-parchment); stroke: var(--color-parchment); stroke-width: 3; stroke-linecap: round; filter: drop-shadow(0 0 2px var(--color-text-darker)) drop-shadow(0 0 2px var(--color-text-darker)); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.left.%]': 'at().x * 100', '[style.top.%]': 'at().y * 100' },
})
export class MapAim {
  readonly area = input.required<ZoomArea>();
  readonly canPoint = input.required<boolean>();
  /** A spot is wanted for a pin: a new one, or the one that is moved. */
  readonly placing = input<{ readonly pin: JournalPoint | null } | null>(null);
  readonly pointed = output<JournalPoint>();

  readonly at = signal<JournalPoint>({ x: .5, y: .5 });

  private readonly cross = viewChild.required<ElementRef<HTMLElement>>('cross');

  focus(): void {
    this.cross().nativeElement.focus();
  }

  /** Where the pin is that is moved, or where the user looks. Not where the cross was left. */
  protected start(): void {
    const pin = this.placing()?.pin;
    if (pin) this.area().bringIntoSight(pin, MARGIN_PX);
    this.at.set(inside(pin ?? this.area().middle()));
  }

  protected point(): void {
    if (this.canPoint() || this.placing()) this.pointed.emit(this.at());
  }

  protected onKey(event: KeyboardEvent): void {
    ignoreHeldEnter(event);
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const arrow = ARROWS[event.key];
    if (arrow) this.move(arrow, event.shiftKey ? SMALL_STEP_PX : STEP_PX);
    else if (event.key === '+' || event.key === '=') this.area().zoomIn();
    else if (event.key === '-') this.area().zoomOut();
    else if (event.key === '0') this.area().showWhole();
    else return;
    event.preventDefault();
    this.area().bringIntoSight(this.at(), MARGIN_PX);
  }

  private move([right, down]: readonly [number, number], px: number): void {
    const { width, height } = this.area().sheet();
    this.at.update(({ x, y }) => inside({ x: x + (right * px) / width, y: y + (down * px) / height }));
  }
}

function inside({ x, y }: JournalPoint): JournalPoint {
  return { x: Math.min(Math.max(x, 0), 1), y: Math.min(Math.max(y, 0), 1) };
}
