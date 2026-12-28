import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { Popover } from '../../../popover/popover';
import { AudienceChoice, AudienceOptionId } from '../../audience/audience-choice/audience-choice';
import { AudienceLabel } from '../../audience/audience-label/audience-label';
import { audienceOptions, samePageWhenOpened } from '../../audience/audience-options';
import { EVERYONE, GM_ONLY, isFor, isSameAudience, playersIn, withToggled } from '../../audience/audience-changes';
import { audienceWords } from '../../audience/audience-words';
import { OPENS_MAP, closedPinWarnings } from '../../audience/closed-links';
import { partReaders, partSign } from '../../audience/part-readers';
import { PinWriting } from '../pin-writing';
import { ChosenReaders, WrittenPin } from '../written-pin';

/** Who will see a new pin. The same window as for one that is there, but nobody gets it before "Save". */
@Component({
  selector: 'app-journal-new-pin-readers',
  imports: [AudienceChoice, AudienceLabel, Popover],
  template: `
    <button #opener type="button" class="who who--box" aria-haspopup="dialog" [attr.aria-expanded]="isOpen()" [attr.aria-label]="'Who sees this pin: ' + sign().words"
      (click)="isOpen.set(!isOpen())" (keydown)="ignoreHeldEnter($event)">
      <app-journal-audience-label [sign]="sign()" />
    </button>
    @if (isOpen()) {
      <app-popover title="Who sees this pin?" [origin]="opener" [startAtTitle]="true" (closed)="isOpen.set(false)">
        <app-journal-audience-choice [options]="options()" [players]="players()" [ticked]="ticked()" (chosen)="choose($event)" (toggled)="toggle($event)" />
        @if (hasNotes()) {
          <div class="notes">
            @for (note of notes(); track note) {
              <p>{{ note }}</p>
            }
          </div>
        }
      </app-popover>
    }
  `,
  styles: `
    /* The rows above keep their place, whatever there is to say. */
    .notes { display: grid; align-content: start; gap: 6px; min-height: 7rem; margin-top: 6px; padding-top: 10px; border-top: 1px solid var(--color-accent-a30); color: var(--color-parchment-a85); overflow-wrap: anywhere; }
  `,
  styleUrl: '../../audience/audience-control/audience-control.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewPinReaders {
  readonly writing = input.required<PinWriting>();
  readonly written = input.required<WrittenPin>();
  protected readonly isOpen = signal(false);
  protected readonly ignoreHeldEnter = ignoreHeldEnter;

  private readonly map = computed(() => this.writing().map()!);
  protected readonly players = computed(() => this.writing().index()!.players);
  /** Whoever the pin brings the map to sees it too. */
  private readonly readers = computed(() => {
    const { audience, opensMap } = this.written().readers();
    return opensMap ? audience : partReaders(this.map().audience, audience);
  });
  protected readonly ticked = computed(() => playersIn(this.readers(), this.players()));
  protected readonly sign = computed(() => {
    const [map, { audience }] = [this.map(), this.written().readers()];
    return isSameAudience(this.readers(), partReaders(map.audience, audience)) ? partSign(map, audience, this.players())
      : { readers: this.readers(), words: audienceWords(this.readers(), this.players()), isOwn: true };
  });
  protected readonly options = computed(() => {
    const [{ audience, opensMap }, map] = [this.written().readers(), this.map()];
    return audienceOptions({ audience: opensMap && audience.kind === 'ALL' ? undefined : audience, readers: this.readers(), page: map, players: this.players(), hasSamePage: this.hasSameMap() });
  });
  private readonly hasSameMap = samePageWhenOpened(() => this.map().audience, this.isOpen);
  protected readonly notes = computed(() => [
    ...(this.map().audience.kind === 'ALL' ? [] : [OPENS_MAP]),
    ...closedPinWarnings([{ link: this.written().link() ?? undefined, readers: this.readers() }], this.writing().index()!.pages, this.players()),
  ]);

  /** Whether there can be some. Their place doesn't come or go with them. */
  protected readonly hasNotes = computed(() => this.hasSameMap() || this.written().link() !== null);

  protected choose(option: AudienceOptionId): void {
    this.set({ audience: option === 'gmOnly' ? GM_ONLY : EVERYONE, opensMap: option === 'everyone' });
    this.isOpen.set(false);
  }

  protected toggle(userId: number): void {
    const audience = withToggled(this.written().readers().audience, this.readers(), this.players(), userId);
    this.set({ audience, opensMap: playersIn(audience, this.players()).some(id => !isFor(this.map().audience, id)) });
  }

  private set(readers: ChosenReaders): void {
    this.written().readers.set(readers);
  }
}
