import { signal } from '@angular/core';

import { JournalPicture } from '../../models/journal-api.model';

/** Keeps track of pictures that can't be loaded, so that a view lays itself out as if there were none. */
export class LoadablePictures {
  private readonly broken = signal<ReadonlySet<string>>(new Set());

  of(thing: { readonly picture?: JournalPicture } | undefined): JournalPicture | undefined {
    const picture = thing?.picture;
    return picture && !this.broken().has(picture.id) ? picture : undefined;
  }

  drop(picture: JournalPicture): void {
    this.broken.update(broken => new Set(broken).add(picture.id));
  }
}
