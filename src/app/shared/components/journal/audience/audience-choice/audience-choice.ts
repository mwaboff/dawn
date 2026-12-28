import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, linkedSignal, output, viewChild } from '@angular/core';

import { JournalAudience, JournalPlayer } from '../../../../models/journal-api.model';
import { DeliberateTaps, isSoonAfter } from '../../../../services/deliberate-taps.service';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { AudienceMark } from '../audience-mark';
import { PlayerName } from '../player-name/player-name';
import { RowMoves } from '../row-moves';

/** `everyone`, `likePage` and `gmOnly` say all there is to say, unlike a tick at one player. */
export type AudienceOptionId = 'everyone' | 'likePage' | 'gmOnly';

export interface AudienceOption {
  readonly id: AudienceOptionId;
  readonly label: string;
  /** One line. It may change, but must not come or go. */
  readonly note?: string;
  readonly sign: JournalAudience;
  readonly isChosen: boolean;
}

/**
 * The choices in a window about who sees something, and each player with a box. While it is open the rows stay
 * where they are: the options are always the same ones, and so are the players. A tap that was meant
 * for something else does nothing.
 */
@Component({
  selector: 'app-journal-audience-choice',
  imports: [AudienceMark, PlayerName],
  templateUrl: './audience-choice.html',
  styleUrl: './audience-choice.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AudienceChoice {
  private readonly taps = inject(DeliberateTaps);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly options = input.required<readonly AudienceOption[]>();
  readonly players = input.required<readonly JournalPlayer[]>();
  /** The players who see it, by user id. */
  readonly ticked = input.required<readonly number[]>();
  /** As `ticked` will be once the server has answered. */
  readonly wanted = input<readonly number[] | null>(null);
  /** Nothing can be chosen now, or only another box ticked. */
  readonly waits = input<'all' | 'options' | null>(null);
  /** Whether a tap came before the GM can have read what the window says about the page. */
  readonly hasToRead = input<(event: MouseEvent) => boolean>(() => false);
  readonly chosen = output<AudienceOptionId>();
  readonly toggled = output<number>();

  readonly ignoreHeldEnter = ignoreHeldEnter;
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  /** As they were when the window opened. Whoever joins meanwhile is in the next one. */
  readonly rows = linkedSignal<readonly JournalPlayer[], readonly JournalPlayer[]>({ source: this.players, computation: (players, before) => before?.value ?? players });
  readonly areBoxesOff = computed(() => this.waits() === 'all');
  private readonly moves = new RowMoves();
  /** Whose box changed when, also from another device. */
  private readonly changedAt = new Map<number, number>();

  constructor() {
    let before: readonly number[] | null = null;
    effect(() => {
      const ticked = this.ticked();
      if (before) this.rows().map(({ userId }) => userId).filter(id => before!.includes(id) !== ticked.includes(id)).forEach(id => this.changedAt.set(id, performance.now()));
      before = ticked;
    });
    afterNextRender(() => this.moves.watch(() => this.host.querySelectorAll('.choice')));
    inject(DestroyRef).onDestroy(() => this.moves.stop());
  }

  /** Whoever has left meanwhile can't be given anything. */
  hasLeft(userId: number): boolean {
    return !this.players().some(player => player.userId === userId);
  }

  isOnItsWay(userId: number): boolean {
    const wanted = this.wanted();
    return wanted !== null && wanted.includes(userId) !== this.ticked().includes(userId);
  }

  choose(event: MouseEvent, option: AudienceOptionId): void {
    if (!this.taps.isMeant(event) || this.waits() || this.hasJustMoved(event) || this.hasToRead()(event)) return;
    this.chosen.emit(option);
  }

  /** Another player right after the first is meant. A row that has just changed or moved was tapped for what was there before. */
  toggle(event: MouseEvent, userId: number): void {
    const hasJustChanged = isSoonAfter(event.timeStamp, this.changedAt.get(userId) ?? -Infinity);
    if (!this.taps.isMeant(event, this.list()?.nativeElement) || this.areBoxesOff() || this.hasLeft(userId) || hasJustChanged || this.hasJustMoved(event) || this.hasToRead()(event)) return;
    this.toggled.emit(userId);
  }

  private hasJustMoved({ currentTarget, timeStamp }: MouseEvent): boolean {
    return isSoonAfter(timeStamp, this.moves.lastMoveOf(currentTarget as Element));
  }
}
