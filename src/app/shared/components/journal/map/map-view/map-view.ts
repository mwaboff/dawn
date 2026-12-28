import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, PLATFORM_ID, afterNextRender, afterRenderEffect, computed, inject, input, linkedSignal, output, signal, viewChild,
  untracked, viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timer } from 'rxjs';

import { AuthService } from '../../../../../core/services/auth.service';
import { JournalAudience, JournalPicture, JournalPoint } from '../../../../models/journal-api.model';
import { DeliberateTaps, SETTLE_MS, isSoonAfter } from '../../../../services/deliberate-taps.service';
import { JournalService } from '../../../../services/journal.service';
import { createStoredIds } from '../../../../utils/stored-ids';
import { Popover } from '../../../popover/popover';
import { EVERYONE } from '../../audience/audience-changes';
import { partReaders } from '../../audience/part-readers';
import { Size } from '../../picture/zoom-area/zoom';
import { Tap, ZoomArea } from '../../picture/zoom-area/zoom-area';
import { SharingMessageLine } from '../../sharing-message/sharing-message';
import { MapAim } from '../map-aim/map-aim';
import { ReadablePin, closestPin, nextInStack, pinName } from '../map-pin';
import { MapPings } from '../map-pings';
import { PinButton } from '../pin-button/pin-button';
import { PinCard } from '../pin-card/pin-card';
import { PinDrag } from '../pin-drag';
import { PinForm } from '../pin-form/pin-form';
import { PinLook, layOutPins } from '../pin-layout';
import { PinNoticeLine } from '../pin-notice/pin-notice';
import { PinSign } from '../pin-sign/pin-sign';
import { PinWho } from '../pin-who/pin-who';
import { PinWriting } from '../pin-writing';
import { PingLayer } from '../ping-layer/ping-layer';

/** The labels find their places anew each time the map has got this much closer. */
const LAYOUT_STEP = 1.12;
/** Half of a pin's button. */
const PIN_REACH_PX = 22;
const MESSAGE_MS = 6_000;
/** Around the spot of a pin that is written, for its label and the finger. */
const SPOT_MARGIN_PX = 72;

/**
 * A map to look around in, with its pins, where a tap points at a spot for everyone who has it. It fills the box
 * that its host gives it.
 */
@Component({
  selector: 'app-journal-map-view',
  imports: [MapAim, PinButton, PinCard, PinDrag, PinForm, PingLayer, PinNoticeLine, PinSign, PinWho, Popover, SharingMessageLine, ZoomArea],
  templateUrl: './map-view.html',
  styleUrls: ['./map-view.css', './map-pins.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapView {
  private readonly journal = inject(JournalService);
  private readonly document = inject(DOCUMENT);
  private readonly taps = inject(DeliberateTaps);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly campaignId = input.required<number>();
  readonly mapId = input.required<string>();
  readonly title = input.required<string>();
  readonly picture = input.required<JournalPicture>();
  /** Exactly those that this reader was sent. */
  readonly pins = input.required<readonly ReadablePin[]>();
  /** Who has the map. Only for a GM. */
  readonly audience = input<JournalAudience>();
  /** Off where a GM sees the map as somebody else does. */
  readonly canPoint = input(true);
  /** For a GM who may change the pins. */
  readonly writing = input<PinWriting | null>(null);
  /** With the ID of the page that a pin leads to. */
  readonly openPage = output<string>();

  private readonly changes = inject(ChangeDetectorRef);
  private readonly area = viewChild(ZoomArea);
  private readonly aim = viewChild(MapAim);
  private readonly form = viewChild(PinForm);
  protected readonly lister = viewChild<ElementRef<HTMLElement>>('lister');
  private readonly labels = viewChildren<string, ElementRef<HTMLElement>>('label', { read: ElementRef });
  protected readonly name = pinName;

  protected readonly url = computed(() => this.journal.pictureUrl(this.campaignId(), this.picture().id));
  protected readonly smallUrl = computed(() => this.journal.pictureUrl(this.campaignId(), this.picture().id, 'small'));
  protected readonly isLoaded = linkedSignal({ source: this.url, computation: () => false });
  protected readonly isMissing = linkedSignal({ source: this.url, computation: () => false });

  /** By the ID of the pin. */
  private readonly labelSizes = signal<ReadonlyMap<string, Size>>(new Map());
  private readonly fonts = signal(0);
  private readonly layoutStep = computed(() => Math.floor(Math.log(this.area()?.zoom().scale ?? 1) / Math.log(LAYOUT_STEP)));
  protected readonly looks = linkedSignal<{ pins: readonly ReadablePin[]; labels: ReadonlyMap<string, Size>; step: number }, ReadonlyMap<string, PinLook>>({
    source: () => ({ pins: this.pins(), labels: this.labelSizes(), step: this.layoutStep() }),
    computation: ({ pins, labels, step }, before) => {
      const { width, height } = this.picture();
      const sheets = [step, step + 1].map(power => LAYOUT_STEP ** power).map(scale => ({ width: width * scale, height: height * scale }));
      return layOutPins(pins.map(({ id, x, y }) => ({ id, x, y, label: labels.get(id) })), sheets, before?.value);
    },
  });

  readonly pings = new MapPings(this.campaignId, this.mapId);
  /** Closes as soon as the map moves. */
  private readonly openPinId = linkedSignal<unknown, string | null>({ source: () => this.area()?.zoom(), computation: () => null });
  protected readonly openPin = computed(() => this.pins().find(({ id }) => id === this.openPinId()) ?? null);
  /** The one that was tapped last, open or not. */
  private lastPinId: string | null = null;
  protected readonly isListOpen = signal(false);

  /** The user has answered the question. */
  private readonly pointed = createStoredIds({
    storageKey: `journal-pointed:${inject(AuthService).user()?.id}`, isBrowser: isPlatformBrowser(inject(PLATFORM_ID)),
  });
  /**
   * The first tap on a map only asks, because most people just want to look around, and says that from then on
   * each tap points.
   */
  protected readonly question = linkedSignal<unknown, JournalPoint | null>({ source: () => this.area()?.zoom(), computation: () => null });
  protected readonly questionPlace = computed(() => {
    const [area, spot] = [this.area(), this.question()];
    if (!area || !spot) return null;
    const x = area.zoom().x + spot.x * area.sheet().width;
    const y = area.zoom().y + spot.y * area.sheet().height;
    return { x, y, shift: (-100 * x) / area.area().width, isBelow: y < 170 };
  });
  /** The next tap is the place of a pin, and points for nobody. */
  protected readonly isPlacing = computed(() => (this.writing()?.placing() ?? null) !== null);
  protected readonly dragged = signal<(JournalPoint & { readonly id: string }) | null>(null);
  /** From where on down the screen a window covers the map. */
  protected readonly covered = linkedSignal<unknown, number>({ source: () => this.writing()?.written(), computation: () => 0 });
  private appearedAt = Infinity;
  /** Taps that began until then were for something else. As in `event.timeStamp`. */
  private ignoredUntil = -Infinity;

  private readonly notice = signal<string | null>(null);
  protected readonly message = computed(() => this.pings.problem() ?? this.notice());

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => (this.appearedAt = performance.now()));
    void this.document.fonts?.ready.then(() => this.fonts.update(times => times + 1));
    afterRenderEffect({
      read: () => {
        this.fonts();
        this.pins();
        this.labelSizes.set(new Map(this.labels().map(({ nativeElement: label }) => [label.dataset['label']!, { width: label.offsetWidth, height: label.offsetHeight }])));
      },
    });
    afterRenderEffect(() => {
      const [spot, area] = [this.writing()?.written()?.place, this.area()];
      // Beside its pin the window moves nothing.
      if (this.covered() > 0 && spot && area) untracked(() => area.bringIntoSight(spot, SPOT_MARGIN_PX));
    });
    let wasWriting = false;
    afterRenderEffect(() => {
      const isWriting = this.form() !== undefined;
      // The button that the window belonged to may be gone, and another one is there.
      if (wasWriting && !isWriting && this.document.activeElement === this.document.body) this.focusMap();
      wasWriting = isWriting;
    });
    afterRenderEffect(() => {
      // From the keyboard, the cross takes over from the button.
      if (this.isPlacing() && this.isByKeyboard()) untracked(() => this.aim()?.focus());
    });
    afterRenderEffect(onCleanup => {
      if (!this.message()) return;
      const wait = timer(MESSAGE_MS).pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
        this.pings.problem.set(null);
        this.notice.set(null);
      });
      onCleanup(() => wait.unsubscribe());
    });
  }

  /** A tap that closes a window is only for that. By the time it is known to be one tap, the window has gone. */
  protected onDown({ timeStamp }: PointerEvent): void {
    if (this.question() !== null || this.document.querySelector('.cdk-overlay-container [role="dialog"]') !== null) this.ignoreUntil(timeStamp);
  }

  /** The second tap of two, where the first has opened the map, closed a window or pressed a button. */
  protected onClick(event: MouseEvent): void {
    const isNew = event.timeStamp < this.appearedAt || isSoonAfter(event.timeStamp, this.appearedAt);
    if (isNew || this.taps.isHasty(event, event.currentTarget as Element)) this.ignoreUntil(event.timeStamp);
  }

  protected onTap(spot: Tap): void {
    this.question.set(null);
    if (spot.time <= this.ignoredUntil) return;
    if (this.isPlacing()) {
      this.setPlace(spot);
      return;
    }
    if (!this.canPoint()) return;
    if (this.pointed.ids()) this.point(spot);
    else this.question.set(spot);
  }

  protected onAim(spot: JournalPoint): void {
    if (performance.now() <= this.ignoredUntil) return;
    if (this.isPlacing()) this.setPlace(spot);
    else this.point(spot);
  }

  /** The next tap or press is the second one of two, and still about the pin. */
  protected setPlace(spot: JournalPoint): void {
    this.writing()!.setPlace(spot);
    this.ignoreUntil(performance.now() + SETTLE_MS);
    this.changes.detectChanges();
    this.form()?.focus();
  }

  protected startMoving(pin: ReadablePin): void {
    this.closePin();
    this.writing()!.startPlacing(pin);
  }

  protected onDrag(pin: ReadablePin, to: JournalPoint | null): void {
    this.closePin();
    this.dragged.set(to && { ...to, id: pin.id });
  }

  /** Nobody has it, also if it is for a player who doesn't have the map. One that is as the map is needs no sign of its own. */
  protected isHidden({ audience }: ReadablePin): boolean {
    return audience !== undefined && audience.kind !== 'ALL' && partReaders(this.audience() ?? EVERYONE, audience).kind === 'GM';
  }

  protected placeOf(pin: ReadablePin): JournalPoint {
    const dragged = this.dragged();
    return dragged?.id === pin.id ? dragged : pin;
  }

  protected coverFrom(top: number | null): void {
    this.covered.set(top === null ? 0 : Math.max(0, this.host.getBoundingClientRect().bottom - top));
  }

  protected answer(): void {
    this.pointed.update(() => ['map']);
    this.point(this.question()!);
  }

  protected point(spot: JournalPoint): void {
    this.question.set(null);
    this.notice.set(this.audience()?.kind === 'GM' ? 'The players don’t have this map.' : null);
    this.pings.send(spot);
  }

  /** Buttons are larger than their signs and can overlap, so the finger means the closest one. */
  protected onPin(event: MouseEvent, pin: ReadablePin): void {
    if (event.timeStamp <= this.ignoredUntil) return;
    const area = this.area();
    const isOnSign = event.detail > 0 && !(event.target as Element).closest('[data-label]');
    const closest = area && isOnSign ? closestPin(this.pins(), area.spotOf(event), area.sheet(), PIN_REACH_PX) : null;
    this.question.set(null);
    this.lastPinId = closest ? nextInStack(this.pins(), closest, area!.sheet(), this.lastPinId).id : pin.id;
    this.openPinId.set(this.lastPinId);
  }

  protected goToPin(pin: ReadablePin): void {
    this.isListOpen.set(false);
    this.area()?.bringIntoSight(pin);
    this.openPinId.set(pin.id);
  }

  protected closePin(): void {
    this.openPinId.set(null);
  }

  private ignoreUntil(time: number): void {
    this.ignoredUntil = Math.max(this.ignoredUntil, time);
  }

  private isByKeyboard(): boolean {
    return this.document.activeElement?.matches(':focus-visible') ?? false;
  }

  /** For a button that had the focus and has gone. */
  protected focusMap(): void {
    this.host.querySelector<HTMLElement>('app-journal-zoom-area')?.focus();
  }

  protected buttonOf({ id }: ReadablePin): HTMLElement {
    return Array.from(this.host.querySelectorAll<HTMLElement>('[data-pin]')).find(button => button.dataset['pin'] === id) ?? this.host;
  }
}
