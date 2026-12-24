import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { RulePlace } from '../../../../models/gm-panel.model';
import { RuleResult, markWords, searchWords } from '../../rules-search';

/** Enough to see why a topic was found. All rows are in the topic, which opens whole. */
const HITS_SHOWN = 4;

/** What a search found: each topic with the rows that matched. */
@Component({
  selector: 'app-rules-results',
  templateUrl: './rules-results.html',
  styleUrl: './rules-results.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
})
export class RulesResults {
  readonly results = input.required<readonly RuleResult[]>();
  readonly query = input.required<string>();
  readonly current = input<RulePlace | null>(null);
  readonly opened = output<RulePlace>();

  private readonly words = computed(() => searchWords(this.query()));

  protected readonly entries = computed(() =>
    this.results().map(({ topic, hits }) => ({
      topic,
      title: this.marked(topic.title),
      more: hits.length - HITS_SHOWN,
      hits: hits.slice(0, HITS_SHOWN).map(({ position, label, text }) => ({
        position,
        label: this.marked(label),
        text: this.marked(this.marked(label).some(part => part.isMatch) ? text : this.fromFirstMatch(text)),
      })),
    })),
  );

  private marked(text: string) {
    return markWords(text, this.words());
  }

  /** Two lines are shown, so a long row starts shortly before the first word that matched. */
  private fromFirstMatch(text: string): string {
    const parts = this.marked(text);
    const first = parts.findIndex(part => part.isMatch);
    const at = parts.slice(0, first).reduce((length, part) => length + part.text.length, 0);
    return at < 70 ? text : `… ${text.slice(text.indexOf(' ', at - 45) + 1)}`;
  }
}
