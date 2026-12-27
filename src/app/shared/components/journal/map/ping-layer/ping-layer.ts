import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, input, linkedSignal, signal, viewChildren } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timer } from 'rxjs';

import { Size } from '../../picture/zoom-area/zoom';
import { ZoomArea } from '../../picture/zoom-area/zoom-area';
import { quoted } from '../../quoted';
import { ReadablePin, closestPin, pinName } from '../map-pin';
import { MapPing, MapPings } from '../map-pings';
import { NamePlaces, NameToPlace, nameShift, placeNames } from './name-places';

/** From when it is in sight. Just before the name has faded out; not its `animationend`, which comes at once with reduced motion. */
const RING_MS = 2_300;
/** A spot this close to the edge can't be made out. */
const EDGE_PX = 6;
/** A hint stands at least this far from the edge. */
const HINT_PX = 26;
/** Taken by the buttons to zoom, at the right end of the bottom. */
const BUTTONS: Size = { width: 80, height: 180 };
/** With this part of the map's longer side between them, a pin still says where a ping is. */
const NEAR = .12;

/**
 * Where people point, over the map: rings on what is in sight, and at the edge the way to what isn't. It has to
 * lie exactly over its {@link ZoomArea}.
 */
@Component({
  selector: 'app-journal-ping-layer',
  templateUrl: './ping-layer.html',
  styleUrl: './ping-layer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PingLayer {
  readonly area = input.required<ZoomArea>();
  readonly pings = input.required<MapPings>();
  readonly pins = input.required<readonly ReadablePin[]>();

  protected readonly rings = computed(() => this.placed().filter(({ isInSight }) => isInSight));
  private readonly names = viewChildren<string, ElementRef<HTMLElement>>('name', { read: ElementRef });
  /** By the ID of the ping, as soon as the name has been drawn. */
  private readonly nameSizes = signal<ReadonlyMap<number, Size>>(new Map());
  protected readonly nameTops = linkedSignal<{ spots: readonly NameToPlace[]; box: Size }, NamePlaces>({
    source: () => ({
      spots: this.rings().flatMap(({ ping: { id }, x, y }) => {
        const name = this.nameSizes().get(id);
        return name ? [{ id, x, y, name }] : [];
      }),
      box: this.area().area(),
    }),
    computation: ({ spots, box }, last) => placeNames(spots, box, last?.value),
  });
  /** Not for one's own: whoever points and moves on knows. */
  protected readonly hints = computed(() => this.placed().filter(({ isInSight, ping }) => !isInSight && !ping.isMine));
  /** For a screen reader, which can't see the spot. */
  protected readonly said = computed(() => {
    const ping = this.pings().all().filter(({ isSent }) => isSent).at(-1);
    if (!ping) return '';
    const size = this.area().size();
    const pin = closestPin(this.pins(), ping, size, Math.max(size.width, size.height) * NEAR);
    return `${ping.isMine ? 'You point' : `${ping.name} points`} ${pin ? `near ${quoted(pinName(pin))}` : 'at the map'}.`;
  });

  private readonly destroyRef = inject(DestroyRef);
  /** IDs of the pings that are about to end. */
  private readonly ending = new Set<number>();

  constructor() {
    effect(() => {
      for (const { ping } of this.rings()) if (ping.isSent && !this.ending.has(ping.id)) this.endSoon(ping);
    });
    afterRenderEffect({
      read: () => this.nameSizes.set(new Map(this.names().map(({ nativeElement: name }) => [Number(name.dataset['ping']), { width: name.offsetWidth, height: name.offsetHeight }]))),
    });
  }

  /** In px on the screen. */
  private readonly placed = computed(() => {
    const [{ width, height }, zoom, sheet] = [this.area().area(), this.area().zoom(), this.area().sheet()];
    return this.pings().all().map(ping => {
      const [x, y] = [zoom.x + ping.x * sheet.width, zoom.y + ping.y * sheet.height];
      const isInSight = x >= EDGE_PX && y >= EDGE_PX && x <= width - EDGE_PX && y <= height - EDGE_PX;
      const hintY = between(y, HINT_PX, height - HINT_PX);
      const hintX = between(x, HINT_PX, width - (hintY > height - BUTTONS.height ? BUTTONS.width : HINT_PX));
      return { ping, isInSight, x, y, shift: shiftAt(x, width), hintX, hintY, hintShift: shiftAt(hintX, width), turn: Math.atan2(y - hintY, x - hintX) };
    });
  });

  private endSoon(ping: MapPing): void {
    this.ending.add(ping.id);
    timer(RING_MS).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.ending.delete(ping.id);
      this.pings().remove(ping);
    });
  }

  protected show(ping: MapPing): void {
    this.area().bringIntoSight(ping);
  }
}

/** In percent of its own width: with it, a name begins at the left edge, ends at the right one, and is never cut in between. */
function shiftAt(x: number, width: number): number {
  return -100 * nameShift(x, width);
}

function between(value: number, least: number, most: number): number {
  return Math.min(Math.max(value, least), most);
}
