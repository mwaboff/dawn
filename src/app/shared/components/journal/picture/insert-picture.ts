import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';

import { JournalTextEditing } from '../markdown/journal-textarea/journal-text-editing';
import { ChosenPicture, PictureWindow } from './picture-window/picture-window';

/** The button for a picture between the paragraphs. It goes inside `app-journal-textarea-bar`. */
@Component({
  selector: 'app-journal-insert-picture',
  imports: [PictureWindow],
  template: `
    <button #opener type="button" class="tool" title="Picture" aria-label="Picture" aria-haspopup="dialog" [disabled]="!editing.box()" (click)="isOpen.set(true)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 5 5zM4 17l5-5 4 4 3-3 4 4M15.5 9h.01" /></svg>
    </button>
    @if (isOpen()) {
      <app-journal-picture-window title="Picture in the text" nameLabel="What it shows" [campaignId]="campaignId()" [origin]="opener"
        (chosen)="insert($event)" (closed)="isOpen.set(false)" />
    }
  `,
  styles: ':host { display: contents; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InsertPicture {
  readonly campaignId = input.required<number>();

  protected readonly editing = inject(JournalTextEditing);
  readonly isOpen = signal(false);

  insert({ picture, name }: ChosenPicture): void {
    this.editing.box()?.writePicture(picture.id, name);
    this.isOpen.set(false);
  }
}
