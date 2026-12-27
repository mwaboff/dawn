import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, input, output } from '@angular/core';

import { GmJournalIndex, GmJournalPage, JournalAudience } from '../../../../models/journal-api.model';
import { JournalSharing } from '../../journal-sharing';
import { SharingMessageLine } from '../../sharing-message/sharing-message';
import { AudienceChoice, AudienceOption, AudienceOptionId } from '../audience-choice/audience-choice';
import { EVERYONE, GM_ONLY, compareReaders, playersIn, withToggled } from '../audience-changes';
import { readersInSentence } from '../audience-words';
import { closedLinkWarnings } from '../closed-links';
import { nameOnPage, textsOn } from '../describe-sharing';
import { partReaders } from '../part-readers';

/**
 * What the window "Who sees …?" holds for a page or a part that the server has. Each tap counts at once. The
 * choices that say it all close the window, the boxes don't.
 */
@Component({
  selector: 'app-journal-audience-window',
  imports: [AudienceChoice, SharingMessageLine],
  template: `
    @if (sharing().isInDoubt(page().id)) {
      <p class="unknown">There was no answer. Who sees this isn’t known right now.</p>
      <button type="button" class="btn btn--secondary" (click)="sharing().check()">Try again</button>
    } @else {
      <app-journal-audience-choice [options]="options()" [players]="index().players" [ticked]="ticked()" [wanted]="wanted()" (chosen)="choose($event)" (toggled)="toggle($event)" />
      @if (notes().length > 0) {
        <div class="notes">
          @for (note of notes(); track note) {
            <p>{{ note }}</p>
          }
        </div>
      }
    }
    <app-journal-sharing-message isInFront [sharing]="sharing()" />
  `,
  styles: `
    .unknown { padding-block: 4px 12px; font-size: 1.0625rem; }
    .btn { --control-min-h: 44px; font-size: .9375rem; }
    .notes { margin-top: 6px; padding-top: 10px; border-top: 1px solid var(--color-accent-a30); color: var(--color-parchment-a85); overflow-wrap: anywhere; }
    .notes p + p { margin-top: 6px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AudienceWindow implements OnInit, OnDestroy {
  readonly sharing = input.required<JournalSharing>();
  readonly index = input.required<GmJournalIndex>();
  readonly page = input.required<GmJournalPage>();
  /** The id of the page, or of a part of it. */
  readonly id = input.required<string>();
  readonly closed = output<void>();

  private readonly isPage = computed(() => this.id() === this.page().id);
  private readonly isPageHidden = computed(() => this.page().audience.kind === 'GM');
  /** Who it is for by itself. */
  private readonly audience = computed<JournalAudience>(() =>
    this.isPage() ? this.page().audience : this.page().parts.find(({ id }) => id === this.id())?.audience ?? GM_ONLY);
  private readonly readers = computed(() => (this.isPage() ? this.audience() : partReaders(this.page().audience, this.audience())));
  readonly ticked = computed(() => playersIn(this.readers(), this.index().players));
  readonly wanted = computed(() => {
    const wanted = this.sharing().wanted(this.id());
    return wanted && playersIn(wanted, this.index().players);
  });

  readonly options = computed<readonly AudienceOption[]>(() => {
    const readers = this.readers();
    const { players } = this.index();
    // Only then it makes a difference that nobody thinks of.
    const isAllOfThem = readers.kind !== 'ALL' && this.ticked().length === players.length;
    const everyone: AudienceOption = {
      id: 'everyone', label: 'Everyone', sign: EVERYONE, isChosen: readers.kind === 'ALL', note: isAllOfThem ? 'Also players who join later' : undefined,
    };
    if (this.isPage() || !this.isPageHidden()) {
      return [everyone, { id: 'gmOnly', label: 'GM only', sign: GM_ONLY, isChosen: readers.kind === 'GM' }];
    }
    return [
      everyone,
      { id: 'likePage', label: 'Like the page', note: 'GM only', sign: GM_ONLY, isChosen: this.audience().kind === 'ALL' },
      { id: 'gmOnly', label: 'Always GM only', sign: GM_ONLY, isChosen: this.audience().kind === 'GM' },
    ];
  });

  /** What the page doesn't open, whom the part waits for, and what its links give away. */
  readonly notes = computed(() => {
    const page = this.page();
    const { pages, players } = this.index();
    const hidden = this.isPage() ? page.parts.filter(({ audience }) => audience.kind === 'GM').map(({ id, heading }) => (heading ? nameOnPage(page, id) : 'a part without a heading')) : [];
    const waiting = this.isPage() ? GM_ONLY : compareReaders(this.readers(), this.audience(), players).gained;
    return [
      ...(waiting.kind === 'SOME' ? [`${readersInSentence(waiting, players)} will see it once they have the page.`] : []),
      ...(hidden.length > 0 ? [`Stays GM only: ${[...new Set(hidden)].join(', ')}.`] : []),
      ...closedLinkWarnings(textsOn(page, this.id()), pages, players, 'in it'),
    ];
  });

  ngOnInit(): void {
    this.sharing().hasWindow.set(true);
    // What it says is about something else by now.
    if (!this.sharing().message()?.stays) this.sharing().message.set(null);
  }

  ngOnDestroy(): void {
    this.sharing().hasWindow.set(false);
  }

  choose(option: AudienceOptionId): void {
    // On a hidden page "like the page" opens nothing, and neither does "everyone" without the page.
    this.sharing().share(this.page(), this.id(), option === 'gmOnly' ? GM_ONLY : EVERYONE, !this.isPage() && option === 'everyone');
    this.closed.emit();
  }

  toggle(userId: number): void {
    const { players } = this.index();
    const wanted = this.sharing().wanted(this.id());
    this.sharing().share(this.page(), this.id(), wanted ? withToggled(wanted, wanted, players, userId) : withToggled(this.audience(), this.readers(), players, userId));
  }
}
