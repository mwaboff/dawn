import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { JournalService } from '../../../../services/journal.service';
import { readText } from './journal-text.utils';

/** Draws the text of a Journal part or line: Markdown, without ever making HTML of what was typed. */
@Component({
  selector: 'app-journal-text',
  imports: [NgTemplateOutlet],
  templateUrl: './journal-text.html',
  styleUrl: './journal-text.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JournalText {
  private readonly journal = inject(JournalService);

  readonly text = input.required<string>();
  /** For the addresses of pictures. */
  readonly campaignId = input.required<number>();
  /** The pages the reader has. A link to one of them opens it. */
  readonly pages = input<readonly { id: string }[]>([]);
  readonly openPage = output<string>();

  private readonly pageIds = computed(() => new Set(this.pages().map(page => page.id)));
  readonly nodes = computed(() => readText(this.text(), this.pageIds()));

  pictureUrl(pictureId: string): string {
    return this.journal.pictureUrl(this.campaignId(), pictureId);
  }
}
