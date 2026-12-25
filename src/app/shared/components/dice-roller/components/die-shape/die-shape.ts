import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DiceType } from '../../../../models/dice-roller.model';

export type DieTone = 'hope' | 'fear';

interface Silhouette {
  path: string;
  textY: number;
  labelSize: number;
}

const SILHOUETTES: Readonly<Record<DiceType, Silhouette>> = {
  d4: { path: 'M0,-21 22,14 -22,14Z', textY: 8, labelSize: 10 },
  d6: {
    path: 'M-18,-20H18A2,2 0 0 1 20,-18V18A2,2 0 0 1 18,20H-18A2,2 0 0 1 -20,18V-18A2,2 0 0 1 -18,-20Z',
    textY: 4,
    labelSize: 10,
  },
  d8: { path: 'M0,-22 20,0 0,22 -20,0Z', textY: 4, labelSize: 10 },
  d10: { path: 'M0,-22 18,-5 18,5 0,22 -18,5 -18,-5Z', textY: 4, labelSize: 9 },
  d12: {
    path: 'M0,-22 12.9,-17.8 20.9,-6.8 20.9,6.8 12.9,17.8 0,22 -12.9,17.8 -20.9,6.8 -20.9,-6.8 -12.9,-17.8Z',
    textY: 4,
    labelSize: 9,
  },
  d20: { path: 'M0,-22 19.1,-11 19.1,11 0,22 -19.1,11 -19.1,-11Z', textY: 4, labelSize: 10 },
  d100: { path: 'M21,0A21,21 0 1 1 -21,0A21,21 0 1 1 21,0Z', textY: 4, labelSize: 9 },
};

/**
 * A die drawn as its silhouette, with its size ("d8") on its face, or the number it rolled.
 *
 * Decorative: callers say what the die means in text. They also size it, by giving
 * `<app-die-shape>` a width in their own stylesheet, and can set `--die-face`, `--die-edge` and
 * `--die-ink` there.
 */
@Component({
  selector: 'app-die-shape',
  templateUrl: './die-shape.html',
  styleUrl: './die-shape.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-hope]': "tone() === 'hope'",
    '[class.is-fear]': "tone() === 'fear'",
  },
})
export class DieShape {
  readonly type = input.required<DiceType>();
  /** The rolled number. Null leaves the face blank, for a die still rolling. */
  readonly value = input<number | null>();
  /** Colours it as one of the Duality Dice. */
  readonly tone = input<DieTone>();

  protected readonly silhouette = computed(() => SILHOUETTES[this.type()]);
}
