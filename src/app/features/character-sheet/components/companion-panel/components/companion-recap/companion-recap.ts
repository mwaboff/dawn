import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { CreateCompanionRequest } from '../../../../../../shared/models/companion-api.model';
import { Experience, isExperienceComplete } from '../../../../../../shared/models/experience.model';
import { titleCase } from '../../../../../../shared/utils/text.utils';
import { COMPANION_FORM_DEFAULTS } from '../companion-form-modal/companion-form.schema';

export interface NewCompanion {
  payload: Omit<CreateCompanionRequest, 'characterSheetId'>;
  experiences: Experience[];
}

/** Everything a companion is about to be created with, for the beta Review steps. */
@Component({
  selector: 'app-companion-recap',
  templateUrl: './companion-recap.html',
  styleUrls: ['../../../../../../shared/styles/review-recap.css', './companion-recap.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanionRecap {
  readonly companion = input.required<NewCompanion>();

  /** The request, with the values the server uses for anything left blank. */
  readonly stats = computed(() => {
    const { payload } = this.companion();
    return {
      ...payload,
      evasion: payload.evasion ?? COMPANION_FORM_DEFAULTS['evasion'],
      stressMax: payload.stressMax ?? COMPANION_FORM_DEFAULTS['stressMax'],
    };
  });

  /** For example "d6 Physical, Melee". */
  readonly attackLine = computed(() => {
    const { damageDice, damageType, attackRange } = this.companion().payload;
    const type = titleCase(damageType ?? COMPANION_FORM_DEFAULTS['damageType']);
    return `${damageDice.toLowerCase()} ${type}, ${titleCase(attackRange)}`;
  });

  readonly experiences = computed(() => this.companion().experiences.filter(isExperienceComplete));
}
