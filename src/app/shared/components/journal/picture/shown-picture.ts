import { ChangeDetectionStrategy, Component, DestroyRef, booleanAttribute, computed, inject, input, linkedSignal, signal } from '@angular/core';

import { JournalPicture } from '../../../models/journal-api.model';
import { JournalService } from '../../../services/journal.service';
import { DOUBLE_CLICK_MS } from '../../../utils/double-click.utils';
import { PictureViewer } from './picture-viewer/picture-viewer';
import { Size } from './zoom-area/zoom';

/** Of a picture in a text the size may not be known. */
export type PictureRef = Pick<JournalPicture, 'id'> & Partial<Size>;

/**
 * A picture to read with: a tap shows it on the whole screen. It fills the box that its host gives it, which has
 * a size of its own, so that nothing moves when the picture arrives or doesn't. By itself it has the shape of the
 * picture, or one that suits most, and is no larger than that. `--max-width` and `--max-height` make it smaller. `--picture-fit: cover` lets it be cut.
 */
@Component({
  selector: 'app-journal-picture',
  imports: [PictureViewer],
  template: `
    @if (isMissing()) {
      <div class="missing">
        <p><span class="words">This picture is missing.</span> <button type="button" class="again" (click)="isMissing.set(false)"><span class="sign" aria-hidden="true">↻</span><span class="words">Try again</span></button></p>
      </div>
    } @else {
      <button type="button" class="open" aria-haspopup="dialog" (click)="isLarge.set(true)">
        <img #image [src]="url()" [alt]="label() || 'Picture'" loading="lazy" (load)="onLoaded(image)" (error)="isMissing.set(true)" />
      </button>
    }
    @if (isLarge()) {
      <app-journal-picture-viewer [url]="largeUrl()" [label]="label()" [size]="size()" (closed)="close()" />
    }
    @if (isSettling()) {
      <div class="shield"></div>
    }
  `,
  styles: `
    :host {
      display: block;
      /* Not too small for a finger. */
      width: min(100%, max(44px, min(var(--max-width, 100%), var(--width, 100%), var(--max-height, 100vh) * var(--shape, 1.5))));
      min-height: 44px;
      max-height: var(--max-height, none);
      aspect-ratio: var(--shape, 1.5);
      overflow: hidden; border: 1px solid var(--color-accent-a30); border-radius: 4px; background: var(--color-bg-darker);
    }
    .open { display: block; width: 100%; height: 100%; cursor: zoom-in; }
    .open:focus-visible { outline-offset: -4px; }
    /* What it shows is read out, and not drawn while it loads. */
    img { display: block; width: 100%; height: 100%; object-fit: var(--picture-fit, contain); object-position: var(--picture-position, 50% 50%); color: transparent; }
    .missing { container-type: size; height: 100%; }
    .missing p { display: grid; place-content: center; justify-items: center; height: 100%; padding: 4px; font-size: .9375rem; line-height: 1.4; text-align: center; color: var(--color-parchment-a80); }
    .sign { display: none; }
    /* Where the words have no room below each other they stand in a line, and where that has none either they are only read out. */
    @container (height < 74px) {
      .missing p { grid-auto-flow: column; align-items: center; column-gap: 8px; padding: 0; }
    }
    @container (width < 100px) or ((width < 280px) and (height < 74px)) {
      .missing p { padding: 0; }
      .words { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      .sign { display: inline; font-size: 1.25rem; }
    }
    /* What lies under the button that closed the large view gets nothing of a double tap. */
    .shield { position: fixed; inset: 0; z-index: 1200; }
    .again { min-width: 44px; min-height: 44px; color: var(--color-accent-bright); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  `,
  host: { '[style.--shape]': 'shape()', '[style.--width.px]': 'picture().width' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShownPicture {
  private readonly journal = inject(JournalService);

  readonly campaignId = input.required<number>();
  readonly picture = input.required<PictureRef>();
  /** What it shows, if that is known. */
  readonly label = input('');

  /** For a small place, where the small file is as sharp. */
  readonly isSmall = input(false, { transform: booleanAttribute });

  /** Only what is known from the start, because the frame must not change any more. */
  readonly shape = computed(() => {
    const { width, height } = this.picture();
    return width && height ? width / height : null;
  });
  readonly largeUrl = computed(() => this.journal.pictureUrl(this.campaignId(), this.picture().id));
  readonly url = computed(() => (this.isSmall() ? this.journal.pictureUrl(this.campaignId(), this.picture().id, 'small') : this.largeUrl()));
  /** Another picture has its own chance. */
  readonly isMissing = linkedSignal({ source: this.url, computation: () => false });
  readonly isLarge = signal(false);
  readonly isSettling = signal(false);
  private timer: ReturnType<typeof setTimeout> | undefined;
  readonly size = linkedSignal<Size | null>(() => {
    const { width, height } = this.picture();
    return width && height ? { width, height } : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  close(): void {
    this.isLarge.set(false);
    this.isSettling.set(true);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.isSettling.set(false), DOUBLE_CLICK_MS);
  }

  onLoaded({ naturalWidth: width, naturalHeight: height }: HTMLImageElement): void {
    if (!this.size()) this.size.set({ width, height });
  }
}
