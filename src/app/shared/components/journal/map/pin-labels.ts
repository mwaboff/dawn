import { DOCUMENT } from '@angular/common';
import { ElementRef, Signal, afterRenderEffect, computed, inject, linkedSignal, signal, untracked } from '@angular/core';

import { Size } from '../picture/zoom-area/zoom';
import { ZoomArea } from '../picture/zoom-area/zoom-area';
import { ReadablePin } from './map-pin';
import { LabelSide, PinLook, layOutPins } from './pin-layout';

/** The labels find their places anew each time the map has got this much closer. */
const LAYOUT_STEP = 1.12;

/** What {@link PinLabels} needs to know of its map. */
export interface MapForLabels {
  readonly pins: Signal<readonly ReadablePin[]>;
  readonly picture: Signal<Size>;
  readonly area: Signal<ZoomArea | undefined>;
  /** The labels as they are drawn. Each has the ID of its pin as `data-label`, and its text in an element of its own. */
  readonly boxes: Signal<readonly ElementRef<HTMLElement>[]>;
}

interface LabelSize extends Size {
  readonly text: string;
}

/** How large the labels of a map are, where they stand, and which are to be seen. Make it in a field of the view that draws them. */
export class PinLabels {
  /** By the ID of the pin. */
  private readonly sizes = signal<ReadonlyMap<string, LabelSize>>(new Map());
  private readonly step = computed(() => Math.floor(Math.log(this.map.area()?.zoom().scale ?? 1) / Math.log(LAYOUT_STEP)));
  readonly looks = linkedSignal<{ pins: readonly ReadablePin[]; sizes: ReadonlyMap<string, Size>; step: number }, ReadonlyMap<string, PinLook>>({
    source: () => ({ pins: this.map.pins(), sizes: this.sizes(), step: this.step() }),
    computation: ({ pins, sizes, step }, before) => {
      const { width, height } = this.map.picture();
      const sheets = [step, step + 1].map(power => LAYOUT_STEP ** power).map(scale => ({ width: width * scale, height: height * scale }));
      return layOutPins(pins.map(({ id, x, y }) => ({ id, x, y, label: sizes.get(id) })), sheets, before?.value);
    },
  });
  /** The pins that are in sight. It stays the same while the map moves, until one comes or goes. */
  private readonly inSight = computed<ReadonlySet<string>>(() => {
    const area = this.map.area();
    if (!area) return new Set();
    const [zoom, sheet, { width, height }] = [area.zoom(), area.sheet(), area.area()];
    const isIn = (at: number, room: number) => at >= 0 && at <= room;
    return new Set(this.map.pins().filter(({ x, y }) => isIn(zoom.x + x * sheet.width, width) && isIn(zoom.y + y * sheet.height, height)).map(({ id }) => id));
  }, { equal: (a, b) => a.size === b.size && [...a].every(id => b.has(id)) });

  constructor(private readonly map: MapForLabels) {
    // In another font they have other sizes.
    void inject(DOCUMENT).fonts?.ready.then(() => this.sizes.set(new Map()));
    afterRenderEffect({
      read: () => {
        map.pins();
        const known = this.sizes();
        const sizes = new Map(map.boxes().map(({ nativeElement: box }) => {
          const [id, text] = [box.dataset['label']!, box.textContent!];
          const size = known.get(id);
          return [id, size?.text === text ? size : { text, ...measure(box) }];
        }));
        const isSame = sizes.size === known.size && [...sizes].every(([id, size]) => known.get(id) === size);
        if (!isSame) untracked(() => this.sizes.set(sizes));
      },
    });
  }

  /** Null while there is no room for the label. Without its pin in sight it would only be a riddle at the edge. */
  sideOf({ id }: ReadablePin): LabelSide | null {
    return this.inSight().has(id) ? this.looks().get(id)?.side ?? null : null;
  }

  /** As wide as the longest line. Null until that is known: by itself, a text that breaks takes all the room it may have. */
  widthOf({ id, label }: ReadablePin): number | null {
    const size = this.sizes().get(id);
    return size && size.text === label ? size.width : null;
  }
}

function measure(box: HTMLElement): Size {
  const { paddingLeft, paddingRight } = getComputedStyle(box);
  const padding = (parseFloat(paddingLeft) || 0) + (parseFloat(paddingRight) || 0);
  return { width: Math.ceil(box.firstElementChild!.getBoundingClientRect().width) + padding, height: box.offsetHeight };
}
