import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, inject, input, output, viewChild } from '@angular/core';

import { focusCentered } from '../../../../../../utils/focus.utils';
import { SaveProblem } from '../../../../../save-problem/save-problem';
import { RosterEntry } from '../../../../roster';

const MAX_LENGTH = 2000;
/** From here on the GM is told how much room is left. */
const NEARLY_FULL = 1800;

/** What the GM wrote about an adversary, or about all Minions of a kind. */
@Component({
  selector: 'app-run-note',
  templateUrl: './run-note.html',
  styleUrl: './run-note.css',
  imports: [SaveProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunNote {
  private readonly injector = inject(Injector);
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  readonly entry = input.required<RosterEntry>();
  readonly readonly = input(false);
  readonly isNotSaved = input(false);

  /** For every key, so that nothing typed is only kept here. */
  readonly typed = output<string>();
  readonly done = output<void>();
  readonly retrySave = output<void>();

  readonly maxLength = MAX_LENGTH;
  readonly note = computed(() => this.entry().creatures[0].note ?? '');
  readonly isNearlyFull = computed(() => this.note().length >= NEARLY_FULL);
  /** Written on single Minions before they shared a stat block. */
  readonly otherNotes = computed(() => this.entry().creatures.slice(1).flatMap(({ note }) => note || []));

  onInput(event: Event): void {
    this.typed.emit((event.target as HTMLTextAreaElement).value);
  }

  /** The button goes with its message. */
  onRetry(): void {
    this.retrySave.emit();
    focusCentered(() => this.box().nativeElement, this.injector);
  }
}
