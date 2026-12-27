import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, output, viewChild } from '@angular/core';

import { JournalAudience, JournalPlayer } from '../../../../models/journal-api.model';
import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { AudienceMark } from '../audience-mark';
import { DeliberateTaps, isSoonAfter } from '../deliberate-taps';
import { PlayerName } from '../player-name/player-name';

/** `everyone`, `likePage` and `gmOnly` say all there is to say, unlike a tick at one player. */
export type AudienceOptionId = 'everyone' | 'likePage' | 'gmOnly';

export interface AudienceOption {
  readonly id: AudienceOptionId;
  readonly label: string;
  readonly note?: string;
  readonly sign: JournalAudience;
  readonly isChosen: boolean;
}

/** The choices in a window about who sees something, and each player with a box. A tap that was meant for something else does nothing. */
@Component({
  selector: 'app-journal-audience-choice',
  imports: [AudienceMark, PlayerName],
  templateUrl: './audience-choice.html',
  styleUrl: './audience-choice.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AudienceChoice {
  private readonly taps = inject(DeliberateTaps);

  readonly options = input.required<readonly AudienceOption[]>();
  readonly players = input.required<readonly JournalPlayer[]>();
  /** The players who see it, by user id. */
  readonly ticked = input.required<readonly number[]>();
  /** As `ticked` will be once the server has answered. */
  readonly wanted = input<readonly number[] | null>(null);
  readonly chosen = output<AudienceOptionId>();
  readonly toggled = output<number>();

  readonly ignoreHeldEnter = ignoreHeldEnter;
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  /** The rows as they last were, and when they changed. */
  private shown: { order: string; ticked: readonly number[] } | null = null;
  private readonly changedAt = new Map<number, number>();

  constructor() {
    effect(() => {
      const rows = this.players().map(({ userId }) => userId);
      const [before, now] = [this.shown, { order: rows.join(), ticked: this.ticked() }];
      this.shown = now;
      if (!before) return;
      rows.filter(id => before.order !== now.order || before.ticked.includes(id) !== now.ticked.includes(id))
        .forEach(id => this.changedAt.set(id, performance.now()));
    });
  }

  isOnItsWay(userId: number): boolean {
    const wanted = this.wanted();
    return wanted !== null && wanted.includes(userId) !== this.ticked().includes(userId);
  }

  choose(event: MouseEvent, option: AudienceOptionId): void {
    if (!isSecondClick(event) && !this.taps.isHasty(event)) this.chosen.emit(option);
  }

  /** Another player right after the first is meant. A row that has just changed or moved was tapped for what it was before. */
  toggle(event: MouseEvent, userId: number): void {
    const hasJustChanged = isSoonAfter(event.timeStamp, this.changedAt.get(userId) ?? -Infinity);
    if (isSecondClick(event) || this.taps.isHasty(event, this.list()?.nativeElement) || hasJustChanged) return;
    this.toggled.emit(userId);
  }
}
