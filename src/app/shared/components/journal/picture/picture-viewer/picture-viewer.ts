import { ChangeDetectionStrategy, Component, input, linkedSignal, output, signal } from '@angular/core';

import { ModalFocusDirective } from '../../../../directives/modal-focus.directive';
import { closeOnBack } from '../../../../utils/close-on-back.utils';
import { Size } from '../zoom-area/zoom';
import { ZoomArea } from '../zoom-area/zoom-area';

/** A picture on the whole screen, to look closely at. The browser's Back closes it, and so does Escape. */
@Component({
  selector: 'app-journal-picture-viewer',
  imports: [ModalFocusDirective, ZoomArea],
  templateUrl: './picture-viewer.html',
  styleUrl: './picture-viewer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PictureViewer {
  readonly url = input.required<string>();
  readonly label = input('');
  /** As far as it is known. The picture itself says it when it is there. */
  readonly size = input<Size | null>(null);
  readonly closed = output<void>();

  protected readonly isMissing = signal(false);
  protected readonly shownSize = linkedSignal<Size>(() => this.size() ?? { width: 3, height: 2 });
  protected readonly close = closeOnBack(() => this.closed.emit());

  protected onLoaded({ naturalWidth: width, naturalHeight: height }: HTMLImageElement): void {
    if (width && height) this.shownSize.set({ width, height });
  }
}
