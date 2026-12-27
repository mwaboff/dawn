import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, inject, input, output } from '@angular/core';

import { JournalPoint } from '../../../models/journal-api.model';
import { EscapeStack } from '../../../services/escape-stack.service';
import { ZoomArea } from '../picture/zoom-area/zoom-area';

/** A mouse that moves less than this has clicked. */
const CLICK_PX = 5;

/**
 * Lets a mouse drag a pin over the map. A finger moves the map instead, also where it begins on a pin. Escape puts
 * the pin back.
 */
@Directive({
  selector: '[appJournalPinDrag]',
  host: {
    '(pointerdown)': 'onDown($event)',
  },
})
export class PinDrag {
  private readonly document = inject(DOCUMENT);
  private readonly escapes = inject(EscapeStack);

  /** Where the pin is. Null if it can't be moved now. */
  readonly appJournalPinDrag = input.required<JournalPoint | null>();
  readonly area = input.required<ZoomArea>();
  /** Where it is while it is dragged, and null when that is over. */
  readonly dragged = output<JournalPoint | null>();
  readonly dropped = output<JournalPoint>();

  /** Where the mouse went down, and how far from the middle of the pin that was, as a part of the map. */
  private held: { readonly x: number; readonly y: number; readonly offset: JournalPoint } | null = null;
  private at: JournalPoint | null = null;
  /** With Escape, and the button of the mouse is still down. */
  private isPutBack = false;
  private leaveEscapes: (() => void) | null = null;
  private listening: AbortController | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.leaveEscapes?.();
      this.listening?.abort();
    });
  }

  protected onDown(event: PointerEvent): void {
    const pin = this.appJournalPinDrag();
    if (!pin || event.pointerType !== 'mouse' || event.button !== 0) return;
    // Or the map would move with it.
    event.stopPropagation();
    this.isPutBack = false;
    const spot = this.area().spotOf(event);
    this.held = { x: event.clientX, y: event.clientY, offset: { x: pin.x - spot.x, y: pin.y - spot.y } };
    // Not on the pin: a quick mouse is off it before it has moved.
    this.listening?.abort();
    this.listening = new AbortController();
    const { signal } = this.listening;
    this.document.addEventListener('pointermove', move => this.onMove(move), { signal });
    this.document.addEventListener('pointerup', () => this.onUp(), { signal });
    this.document.addEventListener('pointercancel', () => this.letGo(), { signal });
  }

  private onMove(event: PointerEvent): void {
    // Let go of outside the window.
    if (event.buttons === 0) this.letGo();
    if (!this.held) return;
    if (!this.at) {
      if (Math.hypot(event.clientX - this.held.x, event.clientY - this.held.y) < CLICK_PX) return;
      this.leaveEscapes = this.escapes.add(() => {
        this.stop();
        this.isPutBack = true;
      });
    }
    const spot = this.area().spotOf(event);
    this.at = { x: clamp(spot.x + this.held.offset.x), y: clamp(spot.y + this.held.offset.y) };
    this.dragged.emit(this.at);
  }

  private onUp(): void {
    if (this.at) this.dropped.emit(this.at);
    if (this.at || this.isPutBack) this.skipClick();
    this.letGo();
  }

  private letGo(): void {
    this.listening?.abort();
    this.stop();
  }

  private stop(): void {
    this.held = null;
    if (!this.at) return;
    this.at = null;
    this.leaveEscapes?.();
    this.leaveEscapes = null;
    this.dragged.emit(null);
  }

  /** The one that ends the drag would open the pin. */
  private skipClick(): void {
    const skip = (event: Event) => event.stopPropagation();
    this.document.addEventListener('click', skip, { capture: true });
    setTimeout(() => this.document.removeEventListener('click', skip, { capture: true }));
  }
}

function clamp(at: number): number {
  return Math.min(Math.max(at, 0), 1);
}
