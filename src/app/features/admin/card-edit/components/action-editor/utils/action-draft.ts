import { WritableSignal, computed, signal } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import {
  AdminActionStep,
  AdminFeatureAction,
  FeatureStepType,
} from '../../../../../../shared/models/feature-action-api.model';
import { clearServerError } from '../../../../../../shared/components/entity-form/entity-form.utils';
import { titleCase } from '../../../../../../shared/utils/text.utils';
import { actionSchema } from '../schema/action-schema';
import { MATERIAL_SCHEMA, STEP_SCHEMAS, newStep } from '../schema/step-schemas';
import { previewAction } from './action-preview.utils';
import { SchemaForm, unshownValues } from './schema-form';

let nextKey = 1;

/** One row of the editor. A removed row stays until the next save, so it can be brought back. */
export abstract class RowDraft {
  readonly key = nextKey++;
  readonly open = signal(false);
  readonly removed = signal(false);
}

export class StepDraft extends RowDraft {
  readonly kindControl: FormControl<FeatureStepType | ''>;
  readonly kind: WritableSignal<FeatureStepType | null>;
  /** Null until a kind is chosen. */
  readonly fields: WritableSignal<SchemaForm | null>;
  readonly materials: WritableSignal<SchemaForm[]>;
  readonly problem = signal('');

  /** Only a craft step has materials. Those of a step that was one are kept in case it is again. */
  private readonly usedMaterials = computed(() => (this.kind() === 'CRAFT' ? this.materials() : []));

  readonly request = computed<AdminActionStep>(() => {
    const { conditionApplied, ...values } = { ...this.fields()?.payload() };
    return {
      stepType: this.kind()!,
      rendersChip: false,
      ...values,
      ...(!!conditionApplied && { conditionApplied: toCode(String(conditionApplied)) }),
      ...(this.kind() === 'CRAFT' && { materials: this.usedMaterials().map(material => material.payload()) }),
    } as AdminActionStep;
  });

  readonly complete = computed(() =>
    !!this.fields()?.complete() && this.usedMaterials().every(material => material.complete()));

  /** The form of each kind tried so far, so that changing the kind and back loses nothing. */
  private readonly forms = new Map<FeatureStepType, SchemaForm>();

  constructor(saved?: AdminActionStep) {
    super();
    const kind = saved?.stepType ?? null;
    this.kindControl = new FormControl<FeatureStepType | ''>(kind ?? '', {
      nonNullable: true, validators: Validators.required,
    });
    this.kind = signal(kind);
    if (saved) this.forms.set(saved.stepType, savedStepForm(saved));
    this.fields = signal(kind && this.forms.get(kind)!);
    this.materials = signal((saved?.materials ?? []).map(materialForm));
    // Ends with the control, which nothing else holds on to.
    this.kindControl.valueChanges.subscribe(value => this.changeKind(value || null));
  }

  addMaterial(): void {
    this.materials.update(materials => [...materials, materialForm({})]);
  }

  removeMaterial(material: SchemaForm): void {
    this.materials.update(materials => materials.filter(other => other !== material));
  }

  validate(): boolean {
    clearServerError(this.kindControl);
    this.kindControl.markAsTouched();
    const needsMaterial = this.kind() === 'CRAFT' && this.materials().length === 0;
    this.problem.set(needsMaterial ? 'Add at least one material.' : '');
    const valid = [this.fields(), ...this.usedMaterials()].map(form => form?.validate() ?? false).every(Boolean);
    if (!valid || needsMaterial) this.open.set(true);
    return valid && !needsMaterial;
  }

  /** A kind that is new to this step starts with what it has in common with the one before it. */
  private changeKind(kind: FeatureStepType | null): void {
    if (kind && !this.forms.has(kind)) {
      this.forms.set(kind, stepForm(kind, { ...this.fields()?.payload(), ...newStep(kind) }));
    }
    this.fields.set(kind && this.forms.get(kind)!);
    this.kind.set(kind);
  }
}

export class ActionDraft extends RowDraft {
  /** Undefined until the action has been saved. */
  readonly id: WritableSignal<number | undefined>;
  readonly fields: SchemaForm;
  readonly steps: WritableSignal<StepDraft[]>;
  readonly problem = signal('');
  readonly keptSteps = computed(() => keptRows(this.steps()));
  readonly preview = computed(() => previewAction(this.request(), this.keptSteps().map(step => step.complete())));

  readonly request = computed<AdminFeatureAction>(() => ({
    ...(this.id() !== undefined && { id: this.id() }),
    ...this.fields.payload(),
    steps: this.keptSteps().map(step => step.request()),
  }) as AdminFeatureAction);

  constructor(saved: AdminFeatureAction, domains: readonly string[]) {
    super();
    const gate = saved.synergyGate?.domain;
    const schema = actionSchema(gate && !domains.includes(gate) ? [...domains, gate] : domains);
    this.id = signal(saved.id);
    this.fields = new SchemaForm(schema, {
      ...saved,
      limit: saved.usesMaxExpression ? 'WORDS' : saved.usesMax ? 'NUMBER' : 'NONE',
    }, unshownValues(schema, saved, ['id', 'steps']));
    this.steps = signal(saved.steps.map(step => new StepDraft(step)));
  }

  addStep(): StepDraft {
    const step = new StepDraft();
    step.open.set(true);
    this.problem.set('');
    this.steps.update(steps => [...steps, step]);
    return step;
  }

  moveStep(step: StepDraft, by: -1 | 1): void {
    this.steps.update(steps => movedRow(steps, step, by));
  }

  validate(): boolean {
    this.problem.set(this.keptSteps().length === 0 ? 'Add at least one step.' : '');
    const valid = [this.fields.validate(), ...this.keptSteps().map(step => step.validate())].every(Boolean)
      && !this.problem();
    if (!valid) this.open.set(true);
    return valid;
  }
}

export function keptRows<T extends RowDraft>(rows: readonly T[]): T[] {
  return rows.filter(row => !row.removed());
}

/** Moves a row past the next one up (-1) or down (1), not counting removed rows. */
export function movedRow<T extends RowDraft>(rows: readonly T[], row: T, by: -1 | 1): T[] {
  const kept = keptRows(rows);
  const neighbor = kept[kept.indexOf(row) + by];
  const result = rows.filter(other => other !== row);
  result.splice(result.indexOf(neighbor) + (by === 1 ? 1 : 0), 0, row);
  return result;
}

function savedStepForm(step: AdminActionStep): SchemaForm {
  return stepForm(step.stepType, step, unshownValues(STEP_SCHEMAS[step.stepType], step, ['id', 'materials']));
}

function stepForm(kind: FeatureStepType, step: Partial<AdminActionStep>, unshown?: object): SchemaForm {
  const { damage } = step;
  return new SchemaForm(STEP_SCHEMAS[kind], {
    ...step,
    amount: step.amount ?? 1,
    conditionApplied: titleCase(step.conditionApplied),
    amountKind: step.amountExpression ? 'WORDS' : 'NUMBER',
    diceCountKind: damage?.diceCountExpression ? 'WORDS' : damage?.diceCount ? 'NUMBER' : 'PROFICIENCY',
    bonusKind: damage?.modifierExpression ? 'WORDS' : damage?.modifier ? 'NUMBER' : 'NONE',
    picksKind: step.choicePicksExpression ? 'WORDS' : step.choicePicks ? 'NUMBER' : '',
  }, unshown);
}

function materialForm(values: object): SchemaForm {
  return new SchemaForm(MATERIAL_SCHEMA, values, unshownValues(MATERIAL_SCHEMA, values));
}

/** Conditions are stored as codes: "On fire" is `ON_FIRE`. */
function toCode(text: string): string {
  return text.trim().toUpperCase().replaceAll(/\s+/g, '_');
}
