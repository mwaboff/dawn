import { ChangeDetectionStrategy, Component, computed, effect, input, model, output, untracked, viewChild } from '@angular/core';

import { JournalPicture } from '../../../../models/journal-api.model';
import { Popover } from '../../../popover/popover';
import { PictureUpload } from '../picture-upload';

export interface ChosenPicture {
  readonly picture: JournalPicture;
  /** What was typed for it, or nothing. */
  readonly name: string;
}

/** The window where a GM chooses a picture and sees it on its way. Closing it gives the picture up. */
@Component({
  selector: 'app-journal-picture-window',
  imports: [Popover],
  templateUrl: './picture-window.html',
  styleUrls: ['./picture-window.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // All of the page, or a file dropped beside the window would take the place of the app.
  host: { '(document:dragover)': '$event.preventDefault()', '(document:drop)': 'drop($event)' },
})
export class PictureWindow {
  readonly campaignId = input.required<number>();
  readonly title = input.required<string>();
  /** The button that opened it. */
  readonly origin = input.required<HTMLElement>();
  /** Asks for a name as well, such as "Title". Without it the picture is chosen as soon as the server has it. */
  readonly nameLabel = input<string>();
  readonly name = model('');
  readonly chosen = output<ChosenPicture>();
  readonly closed = output<void>();

  private readonly popover = viewChild.required(Popover);
  readonly upload = new PictureUpload(this.campaignId);
  readonly isUntouched = computed(() => !this.upload.isBusy() && !this.upload.problem() && !this.upload.picture());
  readonly canAdd = computed(() => this.upload.picture() !== null);

  constructor() {
    effect(() => {
      // What had the focus has made way for something else.
      this.isUntouched();
      this.upload.problem();
      untracked(() => this.popover().focusContent());
    });
    effect(() => {
      if (this.canAdd() && !this.nameLabel()) untracked(() => this.add());
    });
  }

  choose(input: HTMLInputElement): void {
    const file = input.files?.[0];
    // Or choosing the same file again would be no change.
    input.value = '';
    if (file) this.upload.choose(file);
  }

  drop(event: DragEvent): void {
    event.preventDefault();
    const file = event.dataTransfer?.files[0];
    if (file && !this.upload.isBusy()) this.upload.choose(file);
  }

  add(): void {
    const picture = this.upload.picture();
    if (picture) this.chosen.emit({ picture, name: this.name().trim() });
  }
}
