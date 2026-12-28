import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, linkedSignal, output } from '@angular/core';

import { GmJournalIndex, GmJournalPage } from '../../../../models/journal-api.model';
import { DeliberateTaps } from '../../../../services/deliberate-taps.service';
import { JournalSharing } from '../../journal-sharing';
import { SharingMessageLine } from '../../sharing-message/sharing-message';
import { AudienceChoice, AudienceOption, AudienceOptionId } from '../audience-choice/audience-choice';
import { audienceOptions, samePageWhenOpened } from '../audience-options';
import { EVERYONE, GM_ONLY, compareReaders, playersIn, withToggled } from '../audience-changes';
import { readersInSentence } from '../audience-words';
import { changedBehind } from '../changed-behind';
import { OPENS_MAP, hasClosedLinks } from '../closed-links';
import { audienceOf, goesWith, readersOf, staysWith, textsOn, warningsAbout } from '../describe-sharing';

/**
 * What the window "Who sees …?" holds for a page, or a part, line or pin on it, that the server has. Each tap counts at once. The
 * choices that say it all close the window, the boxes don't. While who sees the page is not sure, its rows stay
 * where they are and wait.
 */
@Component({
  selector: 'app-journal-audience-window',
  imports: [AudienceChoice, SharingMessageLine],
  template: `
    @if (behind.hasChanged()) {
      <p class="changed" role="status">This page has changed in the meantime.</p>
    }
    @if (onPage().length > 0) {
      <!-- All of it and before the choices, because a tap on those counts at once. -->
      <div class="on-page" [class.is-not-known]="isNotKnown()">
        @for (sentence of onPage(); track sentence) {
          <p>{{ sentence }}</p>
        }
      </div>
    }
    <app-journal-audience-choice [options]="options()" [players]="index().players" [ticked]="ticked()" [wanted]="wanted()" [waits]="waits()" [hasToRead]="hasToRead"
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
    .changed { margin-bottom: 8px; color: var(--color-parchment-a85); }
    .on-page { padding-bottom: 10px; margin-bottom: 6px; border-bottom: 1px solid var(--color-accent-a30); color: var(--color-parchment-a85); overflow-wrap: anywhere; }
    /* Without moving the rows. */
    .on-page.is-not-known { visibility: hidden; }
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
    p + p { margin-top: 6px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AudienceWindow implements OnInit {
  readonly sharing = input.required<JournalSharing>();
  readonly index = input.required<GmJournalIndex>();
  readonly page = input.required<GmJournalPage>();
  /** The id of the page, or of a part, a line or a pin on it. */
  readonly id = input.required<string>();
  readonly closed = output<void>();

  protected readonly behind = changedBehind(() => this.id());
  private readonly isPage = computed(() => this.id() === this.page().id);
  private readonly pin = computed(() => this.page().pins.find(({ id }) => id === this.id()));
  private readonly isLine = computed(() => this.page().lines.some(({ id }) => id === this.id()));
  protected readonly isNotKnown = computed(() => this.sharing().unsure(this.page().id) === 'notKnown');
  /** Who it is for by itself. */
  private readonly audience = computed(() => audienceOf(this.page(), this.id()));
  private readonly readers = computed(() => readersOf(this.page(), this.id()));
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
    return audienceOptions({ audience, readers, page: this.isPage() ? null : this.page(), isLine: this.isLine(), players: this.index().players, hasSamePage: this.hasSamePage() });
  });
  private readonly hasSamePage = samePageWhenOpened(() => this.page().audience);

  /** What everyone gets who gets the page, and what not. What the GM chooses here doesn't change it. */
  readonly onPage = computed(() => {
    const page = this.page();
    return this.isPage() ? [...(this.hasSamePage() ? goesWith(page) : []), ...staysWith(page, this.index().players)] : [];
  });
  private readonly isJustReplaced = inject(DeliberateTaps).watch(() => this.onPage().join());
  protected readonly hasToRead = (event: MouseEvent) => this.behind.hasToRead(event) || this.isJustReplaced(event);

  /** Whom the part waits for, and what its links give away. */
  readonly notes = computed(() => {
    const page = this.page();
    const { players } = this.index();
    if (this.isNotKnown()) return [];
    const warnings = [...(this.opensMap() ? [OPENS_MAP] : []), ...warningsAbout(page, this.id(), this.index())];
    if (this.isPage()) return warnings;
    const waiting = compareReaders(this.readers(), this.audience(), players).gained;
    return [...(waiting.kind === 'SOME' ? [`${readersInSentence(waiting, players)} will see it once they have the ${page.kind === 'MAP' ? 'map' : 'page'}.`] : []), ...warnings];
  });
  /** Players who don't have the map get it with the pin. */
  private readonly opensMap = computed(() => this.pin() !== undefined && this.page().audience.kind !== 'ALL');
  /** Whether there can be notes while the window is open. Their place doesn't come or go with them. */
  readonly hasNotes = linkedSignal<boolean, boolean>({
    source: () => this.notes().length > 0 || this.pin()?.link !== undefined || hasClosedLinks(textsOn(this.page(), this.id()), this.index().pages),
    computation: (isPossible, before) => isPossible || before?.value === true,
  });

  ngOnInit(): void {
    // What it says is about something else by now. An offer waits behind the window.
    const { message } = this.sharing();
    if (!message()?.stays && !message()?.offer) message.set(null);
  }

  choose(option: AudienceOptionId): void {
    // "Same as the page" opens nothing, and "Everyone" opens the page of a part too.
    this.sharing().choose(this.page(), this.id(), option === 'gmOnly' ? GM_ONLY : EVERYONE, !this.isPage() && option === 'everyone');
    this.closed.emit();
  }

  toggle(userId: number): void {
    const { players } = this.index();
    const ticks = this.sharing().ticks(this.id());
    const [audience, readers] = ticks ? [ticks, ticks] : [this.audience(), this.readers()];
    this.sharing().tick(this.page(), this.id(), withToggled(audience, readers, players, userId));
  }
}
