import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { ShownPicture } from '../../picture/shown-picture';
import { readText } from './journal-text.utils';

/** Draws the text of a Journal part or line: Markdown, without ever making HTML of what was typed. */
@Component({
  selector: 'app-journal-text',
  imports: [NgTemplateOutlet, ShownPicture],
  templateUrl: './journal-text.html',
  styleUrl: './journal-text.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JournalText {
  readonly text = input.required<string>();
  /** For the addresses of pictures. */
  readonly campaignId = input.required<number>();
  /** The pages the reader has. A link to one of them opens it. */
  readonly pages = input<readonly { id: string }[]>([]);
  readonly openPage = output<string>();

  private readonly pageIds = computed(() => new Set(this.pages().map(page => page.id)));
  readonly nodes = computed(() => readText(this.text(), this.pageIds()));
}
