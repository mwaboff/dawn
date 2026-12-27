import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { AudienceControl } from '../../audience/audience-control/audience-control';
import { closedPinWarnings } from '../../audience/closed-links';
import { readersOf } from '../../audience/describe-sharing';
import { partSign, signUnless } from '../../audience/part-readers';
import { ReadablePin } from '../map-pin';
import { PinWriting } from '../pin-writing';

/** Who sees a pin that is on the map, and what of it they can't open. */
@Component({
  selector: 'app-journal-pin-who',
  imports: [AudienceControl],
  template: `
    @if (writing().map(); as map) {
      <app-journal-audience-control isBox [sharing]="writing().sharing" [index]="writing().index()!" [page]="map" [id]="pin().id" [sign]="sign()" />
    }
    @if (hasNotes()) {
      @for (note of notes(); track note) {
        <p>{{ note }}</p>
      }
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    p { margin-top: 8px; font-size: .9375rem; color: var(--color-parchment-a85); overflow-wrap: anywhere; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PinWho {
  readonly writing = input.required<PinWriting>();
  readonly pin = input.required<ReadablePin>();
  readonly hasNotes = input(true);

  protected readonly sign = computed(() => {
    const [writing, { id, audience }] = [this.writing(), this.pin()];
    const page = writing.map()!;
    return signUnless(writing.sharing.unsure(page.id, id), partSign(page.audience, audience!, writing.index()!.players));
  });
  protected readonly notes = computed(() => {
    const [writing, { id, link }] = [this.writing(), this.pin()];
    const { pages, players } = writing.index()!;
    return closedPinWarnings([{ link, readers: readersOf(writing.map()!, id) }], pages, players);
  });
}
