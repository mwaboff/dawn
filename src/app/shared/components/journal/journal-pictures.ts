import { Signal, inject, signal } from '@angular/core';

import { JournalPicture } from '../../models/journal-api.model';
import { JournalService } from '../../services/journal.service';

/**
 * The pictures of a view. One that can't be loaded is dropped, so that the view lays itself out as if there
 * were none. Make it in a field of the component.
 */
export class LoadablePictures {
  private readonly journal = inject(JournalService);
  private readonly broken = signal<ReadonlySet<string>>(new Set());

  constructor(private readonly campaignId: Signal<number>) {}

  of(thing: { readonly picture?: JournalPicture } | undefined): JournalPicture | undefined {
    const picture = thing?.picture;
    return picture && !this.broken().has(picture.id) ? picture : undefined;
  }

  url(picture: JournalPicture, size?: 'small'): string {
    return this.journal.pictureUrl(this.campaignId(), picture.id, size);
  }

  drop(picture: JournalPicture): void {
    this.broken.update(broken => new Set(broken).add(picture.id));
  }
}
