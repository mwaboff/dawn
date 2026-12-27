import { ChangeDetectionStrategy, Component, ElementRef, computed, input, linkedSignal, output, viewChild } from '@angular/core';

import { JournalTextarea } from '../../markdown/journal-textarea/journal-textarea';
import { FrameAnswers } from '../frame-answers';
import { FramePartId, FrameStep } from '../frame-steps';

/** One question about a campaign frame, with room for the answer. */
@Component({
  selector: 'app-journal-frame-question',
  imports: [JournalTextarea],
  templateUrl: './frame-question.html',
  styleUrls: ['./frame-question.css', '../../journal-shared.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FrameQuestion {
  readonly step = input.required<FrameStep>();
  readonly answers = input.required<FrameAnswers>();
  readonly name = input.required<string>();
  readonly answered = output<FrameAnswers>();
  readonly named = output<string>();

  private readonly nameBox = viewChild<ElementRef<HTMLInputElement>>('nameBox');
  private readonly textBox = viewChild(JournalTextarea);
  private readonly ideasSeen = linkedSignal({ source: this.step, computation: () => 0 });

  readonly idea = computed(() => {
    const ideas = this.step().ideas;
    return ideas?.[this.ideasSeen() % ideas.length];
  });

  focus(): void {
    (this.nameBox()?.nativeElement ?? this.textBox())?.focus();
  }

  isChosen(part: FramePartId, text: string): boolean {
    return this.answers().choices[part]?.includes(text) ?? false;
  }

  toggle(part: FramePartId, text: string): void {
    const { choices } = this.answers();
    const chosen = choices[part] ?? [];
    const now = this.isChosen(part, text) ? chosen.filter(other => other !== text) : [...chosen, text];
    this.answered.emit({ ...this.answers(), choices: { ...choices, [part]: now } });
  }

  write(part: FramePartId, text: string): void {
    this.answered.emit({ ...this.answers(), texts: { ...this.answers().texts, [part]: text } });
  }

  showNextIdea(): void {
    this.ideasSeen.update(seen => seen + 1);
  }
}
