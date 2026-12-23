import { LiveAnnouncer } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { focusAfterRender, focusCentered } from '../../../../../../../shared/utils/focus.utils';
import { RowDraft } from '../../utils/action-draft';

/** One row of an ordered list that opens for editing, and can be moved, removed and brought back. */
@Component({
  selector: 'app-editor-row',
  templateUrl: './editor-row.html',
  styleUrl: './editor-row.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorRow {
  private readonly injector = inject(Injector);
  private readonly announcer = inject(LiveAnnouncer);

  readonly row = input.required<RowDraft>();
  /** What the list holds: "Action" or "Step". */
  readonly noun = input.required<string>();
  readonly heading = input.required<string>();
  /** Counted from 1. */
  readonly position = input.required<number>();
  readonly count = input.required<number>();
  /** What the next save does to a removed row. */
  readonly removedNote = input('');

  readonly moved = output<-1 | 1>();

  readonly name = computed(() => `${this.noun().toLowerCase()} ${this.position()}`);

  private readonly toggleButton = viewChild<ElementRef<HTMLButtonElement>>('toggleButton');
  private readonly undoButton = viewChild<ElementRef<HTMLButtonElement>>('undoButton');
  private readonly upButton = viewChild<ElementRef<HTMLButtonElement>>('upButton');
  private readonly downButton = viewChild<ElementRef<HTMLButtonElement>>('downButton');

  onToggle(): void {
    this.row().open.update(open => !open);
  }

  /** Moving a row takes its element out of the page and back, which loses focus, and may move it off screen. */
  onMove(by: -1 | 1): void {
    const target = this.position() + by;
    if (target < 1 || target > this.count()) return;
    this.moved.emit(by);
    this.announcer.announce(`${this.noun()} moved to place ${target} of ${this.count()}`);
    focusCentered(() => (by === -1 ? this.upButton() : this.downButton())?.nativeElement, this.injector);
  }

  onRemove(): void {
    this.row().removed.set(true);
    focusAfterRender(() => this.undoButton(), this.injector);
  }

  onUndo(): void {
    this.row().removed.set(false);
    focusAfterRender(() => this.toggleButton(), this.injector);
  }
}
