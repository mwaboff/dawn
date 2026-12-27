import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, linkedSignal, output, signal,
} from '@angular/core';

import { Point, Size, moved, wholePicture, zoomedAt } from './zoom';

/** One step of a button or key. */
const STEP = 1.6;
/** What a double tap brings closer. */
const DOUBLE_TAP = 2.5;
const DOUBLE_TAP_MS = 300;
/** A finger that moves less than this has tapped. */
const TAP_PX = 10;
/** Of an arrow key. */
const MOVE_PX = 60;

const KEYS: Record<string, Point> = {
  ArrowLeft: { x: MOVE_PX, y: 0 }, ArrowRight: { x: -MOVE_PX, y: 0 }, ArrowUp: { x: 0, y: MOVE_PX }, ArrowDown: { x: 0, y: -MOVE_PX },
};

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
    '(pointercancel)': 'fingers.delete($event.pointerId)',
    '(wheel)': 'onWheel($event)',
    '(keydown)': 'onKey($event)',
    '(dragstart)': '$event.preventDefault()',
  },
})
export class ZoomArea {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Of the picture, in its own px. */
  readonly size = input.required<Size>();
  /** One tap, and not on a button: where on the picture, from 0 to 1 each way. */
  readonly tapped = output<Point>();
  private readonly area = signal<Size>({ width: 1, height: 1 });

  /** All of it, until the user looks closer, and again when the box changes. */
  readonly zoom = linkedSignal(() => wholePicture(this.size(), this.area()));
  protected readonly sheet = computed<Size>(() => {
    const { width, height } = this.size();
    const { scale } = this.zoom();
    return { width: width * scale, height: height * scale };
  });
  protected readonly place = computed(() => `translate(${this.zoom().x}px, ${this.zoom().y}px)`);

  protected readonly fingers = new Map<number, Point>();
  private wentDown: Point | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastTap: (Point & { readonly time: number; readonly place: Point }) | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.forgetTap());
    const measure = () => this.area.set({ width: this.host.clientWidth || 1, height: this.host.clientHeight || 1 });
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

  protected onDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    const at = this.pointOf(event);
    this.fingers.set(event.pointerId, at);
    this.wentDown = this.fingers.size === 1 ? at : null;
  }

  protected onMove(event: PointerEvent): void {
    const before = this.fingers.get(event.pointerId);
    if (!before) return;
    // Let go of outside, before it was held on to.
    if (event.buttons === 0) {
      this.fingers.delete(event.pointerId);
      return;
    }
    const now = this.pointOf(event);
    if (this.wentDown && distance(now, this.wentDown) <= TAP_PX) return;
    this.wentDown = null;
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
    // Such a tap belongs to the button.
    if ((event.target as Element).closest('button, a')) return;
    const at = this.pointOf(event);
    const tap = { ...at, time: event.timeStamp, place: this.placeOf(at) };
    const last = this.lastTap;
    const isDouble = last !== null && tap.time - last.time < DOUBLE_TAP_MS && distance(tap, last) < TAP_PX * 3;
    if (!isDouble) {
      this.sayTapped();
      this.lastTap = tap;
      this.timer = setTimeout(() => this.sayTapped(), DOUBLE_TAP_MS);
      return;
    }
    this.forgetTap();
    if (this.zoom().scale > wholePicture(this.size(), this.area()).scale) this.showWhole();
    else this.zoomBy(DOUBLE_TAP, tap);
  }

  /** Not a double tap, as it turned out. */
  private sayTapped(): void {
    const tap = this.lastTap;
    if (!tap) return;
    this.forgetTap();
    if (tap.place.x >= 0 && tap.place.x <= 1 && tap.place.y >= 0 && tap.place.y <= 1) this.tapped.emit(tap.place);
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

  private zoomBy(factor: number, at?: Point): void {
    const area = this.area();
    this.zoom.update(zoom => zoomedAt(zoom, factor, at ?? { x: area.width / 2, y: area.height / 2 }, this.size(), area));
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
