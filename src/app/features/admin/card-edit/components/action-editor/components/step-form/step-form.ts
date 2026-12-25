import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { EntityFormField } from '../../../../../../../shared/components/entity-form/entity-form-field/entity-form-field';
import { enumField, options } from '../../schema/field-builders';
import { STEP_KIND_LABELS } from '../../schema/step-schemas';
import { StepDraft } from '../../utils/action-draft';
import { EditorRow } from '../editor-row/editor-row';
import { SchemaFields } from '../schema-fields/schema-fields';

@Component({
  selector: 'app-step-form',
  templateUrl: './step-form.html',
  styleUrl: './step-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EditorRow, EntityFormField, SchemaFields],
})
export class StepForm {
  readonly step = input.required<StepDraft>();
  readonly position = input.required<number>();
  readonly count = input.required<number>();
  /** What comes of the step on the sheet. */
  readonly result = input('');

  readonly moved = output<-1 | 1>();

  readonly idPrefix = computed(() => `step-${this.step().key}-`);
  readonly heading = computed(() => {
    const kind = this.step().kind();
    return kind ? STEP_KIND_LABELS[kind] : 'New step';
  });

  readonly kindField = enumField('stepType', 'What happens', options(STEP_KIND_LABELS), {
    required: true,
    emptyLabel: 'Choose one',
    helpText: 'Spending, gaining, clearing, rolls and damage can have a button.',
  });
}
