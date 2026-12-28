import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, inject, input, output, untracked, viewChild,
} from '@angular/core';

import { ignoreHeldEnter, isSecondClick } from '../../../utils/double-click.utils';
import { keyboardHeight, keyboardStep } from '../../../utils/keyboard-height.utils';
import { SaveProblem } from '../../save-problem/save-problem';
import { JournalTextEditing } from '../markdown/journal-textarea/journal-text-editing';
import { revealLine } from '../markdown/journal-textarea/keep-in-sight';
import { WrittenPage } from '../page-editor/written-page';
import { FrameAnswers, UNNAMED_FRAME, switchReaders, withAnswers } from './frame-answers';
import { FrameQuestion } from './frame-question/frame-question';
import { FrameReview } from './frame-review/frame-review';
import { FRAME_STEPS, FramePartId } from './frame-steps';

/**
 * Asks a GM about their campaign, one question at a time, and makes a page of the answers. Every question can
 * be skipped. The page is written like any other: the answers are a draft on the device until the server has it.
 */
@Component({
  selector: 'app-journal-frame-builder',
  imports: [FrameQuestion, FrameReview, SaveProblem],
  templateUrl: './frame-builder.html',
  styleUrls: ['./frame-builder.css', '../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [JournalTextEditing],
  host: { '[class.is-docked]': '!isWide()' },
})
export class FrameBuilder {
  private readonly injector = inject(Injector);
  private readonly editing = inject(JournalTextEditing);

  readonly campaignId = input.required<number>();
  readonly written = input.required<WrittenPage>();
  readonly isWide = input.required<boolean>();
  readonly saved = output<void>();
  /** What was answered stays as a draft. */
  readonly closed = output<void>();

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly questionView = viewChild(FrameQuestion);

  readonly ignoreHeldEnter = ignoreHeldEnter;
  readonly keyboard = keyboardHeight();
  private readonly keyboardStep = keyboardStep(this.keyboard);
  readonly count = FRAME_STEPS.length + 1;
  readonly answers = computed(() => this.written().form().answers!);
  /** Undefined at the end, where the whole is shown. */
  readonly question = computed(() => FRAME_STEPS.at(this.answers().step));
  readonly name = computed(() => this.written().form().title);
  readonly title = computed(() => this.question()?.question ?? (this.name().trim() || UNNAMED_FRAME));
  /** Only at the end: a frame is not made without a look at the whole. */
  readonly problemText = computed(() => {
    const problem = this.written().problem();
    if (!problem || this.question()) return null;
    const because = 'because' in problem && problem.because;
    return `Couldn’t create the frame${because ? `: ${because}` : ''}. Your answers are still here.`;
  });

  constructor() {
    this.arrive();
    afterRenderEffect(() => {
      if (this.keyboardStep() > 0) untracked(() => this.keepLineInSight());
    });
  }

  answer(answers: FrameAnswers): void {
    this.written().change(withAnswers(answers));
  }

  switchReaders(key: string): void {
    this.answer(switchReaders(this.answers(), key as FramePartId));
  }

  /** The second click of a double click would skip a question, or make the page before anybody has looked at it. */
  goOn(event: MouseEvent): void {
    if (isSecondClick(event)) return;
    if (this.question()) this.go(1);
    else this.create();
  }

  back(event: MouseEvent): void {
    if (!isSecondClick(event) && !this.written().isSaving()) this.go(-1);
  }

  /** For the browser's Back. */
  goBack(): void {
    if (this.written().isSaving()) return;
    if (this.answers().step > 0) this.go(-1);
    else this.closed.emit();
  }

  create(): void {
    if (!this.written().isSaving()) this.saved.emit();
  }

  private go(by: 1 | -1): void {
    this.answer({ ...this.answers(), step: this.answers().step + by });
    this.arrive();
  }

  /** Straight into the box where there is a keyboard. On a phone it would cover the question. */
  private arrive(): void {
    afterNextRender(() => {
      this.scroller().nativeElement.scrollTop = 0;
      const question = this.questionView();
      if (this.isWide() && question) question.focus();
      else this.heading().nativeElement.focus();
    }, { injector: this.injector });
  }

  private keepLineInSight(): void {
    const box = this.editing.box();
    if (box?.hasFocus()) revealLine(this.scroller().nativeElement, box.caretLine());
  }
}
