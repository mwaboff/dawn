import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { FormatTextPipe } from '../../pipes/format-text.pipe';
import { CardFeature } from '../daggerheart-card/daggerheart-card.model';

/** The features of a stat block: name, kind and text. */
@Component({
  selector: 'app-stat-block-features',
  templateUrl: './stat-block-features.html',
  styleUrl: './stat-block-features.css',
  imports: [FormatTextPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatBlockFeatures {
  readonly features = input.required<readonly CardFeature[]>();
}
