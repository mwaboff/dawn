import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, input, linkedSignal, output } from '@angular/core';

import { GmJournalIndex, GmJournalPage, JournalAudience } from '../../../../models/journal-api.model';
import { JournalSharing } from '../../journal-sharing';
import { SharingMessageLine } from '../../sharing-message/sharing-message';
import { AudienceChoice, AudienceOption, AudienceOptionId } from '../audience-choice/audience-choice';
import { EVERYONE, GM_ONLY, compareReaders, playersIn, withToggled } from '../audience-changes';
import { audienceWords, readersInSentence } from '../audience-words';
import { closedLinkWarnings, hasClosedLinks } from '../closed-links';
import { nameOnPage, textsOn } from '../describe-sharing';
import { partReaders } from '../part-readers';

/**
 * What the window "Who sees …?" holds for a page or a part that the server has. Each tap counts at once. The
 * choices that say it all close the window, the boxes don't. While who sees the page is not sure, its rows stay
 * where they are and wait.
 */
@Component({
  selector: 'app-journal-audience-window',
  imports: [AudienceChoice, SharingMessageLine],
  template: `
    <app-journal-audience-choice [options]="options()" [players]="index().players" [ticked]="ticked()" [wanted]="wanted()" [waits]="waits()"
      (chosen)="choose($event)" (toggled)="toggle($event)" />
    @if (hasNotes()) {
      <div class="notes" role="region" aria-label="Notes" tabindex="0">
        @for (note of notes(); track note) {
          <p>{{ note }}</p>
        }
      </div>
    }
    <app-journal-sharing-message isInFront [sharing]="sharing()" />
  `,
  styles: `
    /* As high from the start as it will be: on a phone the window hangs at the bottom, and more text would push up the rows. */
    .notes {
      height: 6.4rem;
      margin-top: 6px;
      padding-top: 10px;
      border-top: 1px solid var(--color-accent-a30);
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: var(--color-accent-a30) transparent;
      color: var(--color-parchment-a85);
      overflow-wrap: anywhere;
    }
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
  private readonly isNotKnown = computed(() => this.sharing().unsure(this.page().id) === 'notKnown');
  /** Who it is for by itself. */
  private readonly audience = computed<JournalAudience>(() =>
    this.isPage() ? this.page().audience : this.page().parts.find(({ id }) => id === this.id())?.audience ?? GM_ONLY);
  private readonly readers = computed(() => (this.isPage() ? this.audience() : partReaders(this.page().audience, this.audience())));
  readonly ticked = computed(() => (this.isNotKnown() ? [] : playersIn(this.readers(), this.index().players)));
  readonly wanted = computed(() => {
    const ticks = this.sharing().ticks(this.id());
    return ticks && playersIn(ticks, this.index().players);
  });
  readonly waits = computed(() => {
    const [sharing, pageId] = [this.sharing(), this.page().id];
    if (sharing.isFree(pageId)) return null;
    return sharing.canTick(pageId, this.id()) ? 'options' : 'all';
  });

  /** Always the same ones, whoever sees the page. */
  readonly options = computed<readonly AudienceOption[]>(() => {
    const [audience, readers] = this.isNotKnown() ? [] : [this.audience(), this.readers()];
    const everyone: AudienceOption = {
      id: 'everyone', label: 'Everyone', note: 'Also players who join later', sign: EVERYONE, isChosen: readers?.kind === 'ALL',
    };
    if (this.isPage()) return [everyone, { id: 'gmOnly', label: 'GM only', sign: GM_ONLY, isChosen: audience?.kind === 'GM' }];
    const page = this.page().audience;
    return [
      everyone,
      { id: 'likePage', label: 'Like the page', note: audienceWords(page, this.index().players), sign: page, isChosen: audience?.kind === 'ALL' },
      { id: 'gmOnly', label: 'Always GM only', sign: GM_ONLY, isChosen: audience?.kind === 'GM' },
    ];
  });

  /** What the page doesn't open, whom the part waits for, and what its links give away. */
  readonly notes = computed(() => {
    const page = this.page();
    const { pages, players } = this.index();
    if (this.isNotKnown()) return [];
    const warnings = closedLinkWarnings(textsOn(page, this.id()), pages, players, 'in it');
    if (this.isPage()) return [...this.partsWithOwnReaders(), ...warnings];
    const waiting = compareReaders(this.readers(), this.audience(), players).gained;
    return [...(waiting.kind === 'SOME' ? [`${readersInSentence(waiting, players)} will see it once they have the page.`] : []), ...warnings];
  });
  /** Whether there can be notes while the window is open. Their place doesn't come or go with them. */
  readonly hasNotes = linkedSignal<boolean, boolean>({
    source: () => this.notes().length > 0 || hasClosedLinks(textsOn(this.page(), this.id()), this.index().pages),
    computation: (isPossible, before) => isPossible || before?.value === true,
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
    // "Like the page" opens nothing, and "Everyone" opens the page of a part too.
    this.sharing().choose(this.page(), this.id(), option === 'gmOnly' ? GM_ONLY : EVERYONE, !this.isPage() && option === 'everyone');
    this.closed.emit();
  }

  toggle(userId: number): void {
    const { players } = this.index();
    const ticks = this.sharing().ticks(this.id());
    const [audience, readers] = ticks ? [ticks, ticks] : [this.audience(), this.readers()];
    this.sharing().tick(this.page(), this.id(), withToggled(audience, readers, players, userId), !playersIn(readers, players).includes(userId));
  }

  /** "Stays GM only: “What it means”." */
  private partsWithOwnReaders(): string[] {
    const page = this.page();
    const names = new Map<string, Set<string>>();
    for (const { id, heading, audience } of page.parts) {
      if (audience.kind === 'ALL') continue;
      const words = readersInSentence(audience, this.index().players);
      names.set(words, (names.get(words) ?? new Set()).add(heading ? nameOnPage(page, id) : 'a part without a heading'));
    }
    return [...names].map(([words, parts]) => `Stays ${words === 'GM only' ? words : `with ${words}`}: ${[...parts].join(', ')}.`);
  }
}
