import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, booleanAttribute, computed, inject, input, linkedSignal, output, signal,
} from '@angular/core';

import { Area, Point, Size, Zoom, filledWith, isSameArea, isSameSize, isSameZoom, moved, resized, wholePicture, zoomedAt } from './zoom';

/** One step of a button or key. */
const STEP = 1.6;
/** What a double tap brings closer. */
const DOUBLE_TAP = 2.5;
/** From the lift of one finger to the touch of the next. */
const DOUBLE_TAP_MS = 300;
/** A finger that moves less than this has tapped. */
const TAP_PX = 10;
/** A finger that stays longer rests there. */
const TAP_MS = 500;
/** Of an arrow key. */
const MOVE_PX = 60;
/** How much closer than at first `zoomRound` goes, one after the other. */
const ROUND = [1, 1.8, 3.2];

const KEYS: Record<string, Point> = {
  ArrowLeft: { x: MOVE_PX, y: 0 }, ArrowRight: { x: -MOVE_PX, y: 0 }, ArrowUp: { x: 0, y: MOVE_PX }, ArrowDown: { x: 0, y: -MOVE_PX },
};

/** Where on the picture somebody tapped, from 0 to 1 each way. */
export interface Tap extends Point {
  /** When the finger went down, as in `event.timeStamp`. */
  readonly time: number;
}

/**
 * A box to look around in: drag, pinch, wheel, double tap, and with the focus on it arrows, +, - and 0. What
 * is inside the tag is drawn on a sheet of the picture's size, and moves with it.
 */
@Component({
  selector: 'app-journal-zoom-area',
  template: `<div class="sheet" [style.width.px]="sheet().width" [style.height.px]="sheet().height" [style.transform]="place()"><ng-content /></div>`,
  styles: `
    :host { position: relative; display: block; overflow: hidden; touch-action: none; user-select: none; cursor: grab; }
    :host(:active) { cursor: grabbing; }
    :host(:focus-visible) { outline-offset: -2px; }
    .sheet { position: absolute; top: 0; left: 0; transform-origin: 0 0; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    tabindex: '0',
    '(pointerdown)': 'onDown($event)',
    '(pointermove)': 'onMove($event)',
    '(pointerup)': 'onUp($event)',
    '(pointercancel)': 'letGo($event.pointerId)',
    '(click)': 'onClick()',
    '(wheel)': 'onWheel($event)',
    '(keydown)': 'onKey($event)',
    '(dragstart)': '$event.preventDefault()',
  },
})
export class ZoomArea {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Of the picture, in its own px. */
  readonly size = input.required<Size>();
  /** One tap, and not on a button. */
  readonly tapped = output<Tap>();
  /** Begins so close that the picture fills the box, instead of with all of it. */
  readonly fills = input(false, { transform: booleanAttribute });
  /** Each tap counts at once, so two quick ones bring nothing closer. */
  readonly tapsAtOnce = input(false);
  /** So much of the foot of the box lies behind something else, in px. */
  readonly covered = input(0);
  private readonly box = signal<Size>({ width: 1, height: 1 }, { equal: isSameSize });
  /** The box itself. */
  readonly area = computed<Area>(() => ({ ...this.box(), covered: this.covered() }), { equal: isSameArea });
  private readonly start = computed(() => (this.fills() ? filledWith : wholePicture)(this.size(), this.area()));

  /** Follows the box until the user has looked elsewhere. Then what they look at stays in the middle. */
  readonly zoom = linkedSignal<{ size: Size; area: Area; start: Zoom }, Zoom>({
    source: () => ({ size: this.size(), area: this.area(), start: this.start() }),
    computation: ({ size, area, start }, previous) => {
      const isUntouched = !previous || !isSameSize(previous.source.size, size) || isSameZoom(previous.value, previous.source.start);
      return isUntouched ? start : resized(previous.value, previous.source.area, size, area);
    },
    equal: isSameZoom,
  });
  /** What `zoomRound` goes to next, or null for all of the picture. */
  private readonly nextRound = computed(() => {
    const { scale } = this.zoom();
    return ROUND.map(closer => this.scaledTo(this.start().scale * closer)).find(next => next.scale > scale * 1.05) ?? null;
  });
  readonly isRoundDone = computed(() => this.nextRound() === null);
  /** The picture as it is drawn. */
  readonly sheet = computed<Size>(() => {
    const { width, height } = this.size();
    const { scale } = this.zoom();
    return { width: width * scale, height: height * scale };
  });
  protected readonly place = computed(() => `translate(${this.zoom().x}px, ${this.zoom().y}px)`);

  protected readonly fingers = new Map<number, Point>();
  private wentDown: Point | null = null;
  private wentDownAt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Waits, because it may be the first of two. */
  private lastTap: { readonly at: Point; readonly liftedAt: number; readonly tap: Tap } | null = null;
  private lastDoubleAt = -Infinity;
  /** It counts with its click, because only then a phone lets a tap raise the keyboard. */
  private tapToClick: Tap | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.forgetTap());
    const measure = () => this.box.set({ width: this.host.clientWidth || 1, height: this.host.clientHeight || 1 });
    afterNextRender(() => {
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(measure);
      observer.observe(this.host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  zoomIn(): void {
    this.zoomBy(STEP);
  }

  zoomOut(): void {
    this.zoomBy(1 / STEP);
  }

  showWhole(): void {
    this.zoom.set(wholePicture(this.size(), this.area()));
  }

  /** For a single button: closer, closer, all of it. */
  zoomRound(): void {
    const next = this.nextRound();
    if (next) this.zoom.set(next);
    else this.showWhole();
  }

  /** Moves a spot of the picture, from 0 to 1 each way, to at least `margin` px from the edges and from what covers the foot. Without it, to the middle. */
  bringIntoSight(spot: Point, margin = Infinity): void {
    const [zoom, sheet, area] = [this.zoom(), this.sheet(), this.area()];
    const by = (at: number, room: number) => {
      const least = Math.min(margin, room / 2);
      return Math.min(Math.max(at, least), room - least) - at;
    };
    this.moveBy({ x: by(zoom.x + spot.x * sheet.width, area.width), y: by(zoom.y + spot.y * sheet.height, area.height - this.covered()) });
  }

  /** Where on the picture the pointer is, from 0 to 1 each way. */
  spotOf(event: MouseEvent): Point {
    return this.placeOf(this.pointOf(event));
  }

  /** The spot of the picture that is in the middle of the box. */
  middle(): Point {
    return this.placeOf(this.middleOfArea());
  }

  protected onDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    const at = this.pointOf(event);
    this.fingers.set(event.pointerId, at);
    this.wentDown = this.fingers.size === 1 ? at : null;
    this.wentDownAt = event.timeStamp;
    this.tapToClick = null;
    if (!this.wentDown) this.forgetTap();
    else if (this.lastTap && event.timeStamp - this.lastTap.liftedAt >= DOUBLE_TAP_MS) this.sayTapped();
    // Now it depends on what this finger does.
    else clearTimeout(this.timer);
  }

  protected letGo(pointerId: number): void {
    this.fingers.delete(pointerId);
    this.forgetTap();
  }

  protected onMove(event: PointerEvent): void {
    const before = this.fingers.get(event.pointerId);
    if (!before) return;
    // Let go of outside, before it was held on to.
    if (event.buttons === 0) {
      this.letGo(event.pointerId);
      return;
    }
    const now = this.pointOf(event);
    if (this.wentDown && distance(now, this.wentDown) <= TAP_PX) return;
    this.wentDown = null;
    this.forgetTap();
    // Not before it moves, or a click would never reach what lies on the sheet.
    this.host.setPointerCapture?.(event.pointerId);
    const other = [...this.fingers].find(([id]) => id !== event.pointerId)?.[1];
    this.fingers.set(event.pointerId, now);
    if (!other) {
      this.moveBy({ x: now.x - before.x, y: now.y - before.y });
      return;
    }
    const [was, is] = [middle(before, other), middle(now, other)];
    this.zoomBy(distance(now, other) / Math.max(1, distance(before, other)), was);
    this.moveBy({ x: is.x - was.x, y: is.y - was.y });
  }

  protected onUp(event: PointerEvent): void {
    if (!this.fingers.delete(event.pointerId) || !this.wentDown) return;
    this.wentDown = null;
    // A tap on a button belongs to the button.
    if (event.timeStamp - this.wentDownAt > TAP_MS || (event.target as Element).closest('button, a')) {
      this.forgetTap();
      return;
    }
    const at = this.pointOf(event);
    if (this.tapsAtOnce()) {
      this.forgetTap();
      this.tapToClick = this.tapAt(at);
      return;
    }
    if (this.lastTap && distance(at, this.lastTap.at) < TAP_PX * 3) {
      this.forgetTap();
      this.lastDoubleAt = event.timeStamp;
      if (this.zoom().scale > this.start().scale) this.zoom.set(this.start());
      else this.zoomBy(DOUBLE_TAP, at);
    } else if (this.wentDownAt - this.lastDoubleAt < DOUBLE_TAP_MS) {
      // A third one is still about looking closer.
      this.lastDoubleAt = event.timeStamp;
    } else {
      this.sayTapped();
      this.lastTap = { at, liftedAt: event.timeStamp, tap: this.tapAt(at) };
      this.timer = setTimeout(() => this.sayTapped(), DOUBLE_TAP_MS);
    }
  }

  /** Not a double tap, as it turned out. */
  private sayTapped(): void {
    if (!this.lastTap) return;
    const { tap } = this.lastTap;
    this.forgetTap();
    this.sayIfInside(tap);
  }

  protected onClick(): void {
    const tap = this.tapToClick;
    this.tapToClick = null;
    if (tap) this.sayIfInside(tap);
  }

  private tapAt(at: Point): Tap {
    return { ...this.placeOf(at), time: this.wentDownAt };
  }

  private sayIfInside(tap: Tap): void {
    if (tap.x >= 0 && tap.x <= 1 && tap.y >= 0 && tap.y <= 1) this.tapped.emit(tap);
  }

  private forgetTap(): void {
    clearTimeout(this.timer);
    this.lastTap = null;
  }

  private placeOf({ x, y }: Point): Point {
    const { zoom, sheet } = this;
    return { x: (x - zoom().x) / sheet().width, y: (y - zoom().y) / sheet().height };
  }

  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    // Firefox counts in lines. A pinch on a touchpad comes as small steps of a wheel, with Ctrl.
    const turned = event.deltaY * (event.deltaMode === 1 ? 30 : 1) * (event.ctrlKey ? 5 : 1);
    this.zoomBy(Math.exp(-Math.max(-200, Math.min(200, turned)) / 500), this.pointOf(event));
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target !== this.host) return;
    if (KEYS[event.key]) this.moveBy(KEYS[event.key]);
    else if (event.key === '+' || event.key === '=') this.zoomIn();
    else if (event.key === '-') this.zoomOut();
    else if (event.key === '0') this.showWhole();
    else return;
    event.preventDefault();
  }

  private zoomBy(factor: number, at = this.middleOfArea()): void {
    this.zoom.update(zoom => zoomedAt(zoom, factor, at, this.size(), this.area()));
  }

  private scaledTo(scale: number): Zoom {
    return zoomedAt(this.zoom(), scale / this.zoom().scale, this.middleOfArea(), this.size(), this.area());
  }

  private middleOfArea(): Point {
    return { x: this.area().width / 2, y: this.area().height / 2 };
  }

  private moveBy(by: Point): void {
    this.zoom.update(zoom => moved(zoom, by, this.size(), this.area()));
  }

  private pointOf({ clientX, clientY }: MouseEvent): Point {
    const { left, top } = this.host.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top };
  }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function middle(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
