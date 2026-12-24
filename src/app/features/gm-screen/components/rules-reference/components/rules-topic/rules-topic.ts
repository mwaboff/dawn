import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, input, output, viewChild } from '@angular/core';

import { STATIC_GM_PANELS } from '../../../../content/panel-registry';
import { RulePlace } from '../../../../models/gm-panel.model';
import { GmPanelBlocks } from '../../../gm-panel-blocks/gm-panel-blocks';
import { PinButton } from '../pin-button/pin-button';

/** Room above a row that is brought into view, so that it doesn't stick to the title. */
const MARGIN = 16;

/** One rules topic, always whole. It opens at the top, or at the row that a search found. */
@Component({
  selector: 'app-rules-topic',
  templateUrl: './rules-topic.html',
  styleUrl: './rules-topic.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GmPanelBlocks, PinButton],
})
export class RulesTopic {
  readonly place = input.required<RulePlace>();
  /** Where "Back" leads. Without it, the list is in view and there is no such button. */
  readonly backLabel = input<string>();
  readonly back = output<void>();

  protected readonly topic = computed(() => STATIC_GM_PANELS.find(({ id }) => id === this.place().topicId)!);

  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');

  constructor() {
    // Reads the place itself, so that choosing the same row again brings it back into view.
    afterRenderEffect(() => {
      this.place();
      this.scrollTo(this.foundRow());
    });
  }

  /** Moves the focus to what was opened: the row, or the title. */
  focus(): void {
    (this.foundRow() ?? this.title().nativeElement).focus({ preventScroll: true });
  }

  protected jumpTo(block: number): void {
    const target = this.body().nativeElement.querySelector<HTMLElement>(`[data-block="${block}"]`);
    this.scrollTo(target);
    target?.focus({ preventScroll: true });
  }

  private foundRow(): HTMLElement | null {
    return this.body().nativeElement.querySelector<HTMLElement>('.is-found');
  }

  /** Only the topic scrolls, never the page around it. */
  private scrollTo(target: HTMLElement | null): void {
    const body = this.body().nativeElement;
    const top = target ? target.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop : 0;
    body.scrollTop = Math.max(0, top - MARGIN);
  }
}
