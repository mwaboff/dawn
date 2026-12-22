import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';

import { EntityFormField } from '../../../../shared/components/entity-form/entity-form-field/entity-form-field';
import { buildFormFromSchema } from '../../../../shared/components/entity-form/entity-form.utils';
import {
  CompanionExperienceRows,
  emptyCompanionExperienceNames,
  STARTING_COMPANION_EXPERIENCE_COUNT,
} from '../../../../shared/components/companion-experience-rows/companion-experience-rows';
import { DEFAULT_EXPERIENCE_MODIFIER, Experience } from '../../../../shared/models/experience.model';
import { CompanionDamageType, CompanionDiceType, CompanionRange } from '../../../../shared/models/companion-api.model';
import {
  COMPANION_FORM_DEFAULTS,
  COMPANION_FORM_SCHEMA,
} from '../../../character-sheet/components/companion-panel/components/companion-form-modal/companion-form.schema';
import { CompanionDraft } from '../../models/companion-draft.model';
import { companionStillNeeds } from '../../utils/companion-draft.utils';
import { FlowStep, provideFlowStep } from '../../../../shared/models/flow-step.model';

/**
 * Character-creation step for the Beastbound Ranger's "Companion" foundation feature. Reuses
 * `COMPANION_FORM_SCHEMA` -- the same schema `CompanionFormModal` uses to edit a companion from
 * the character sheet -- so there is exactly one shape for "the fields that make a companion",
 * not a second copy that could drift from it.
 *
 * Its two starting Experiences use `CompanionExperienceRows` -- shared with `CompanionFormModal`,
 * and deliberately not the character-facing `ExperienceSelector` (see `CompanionExperienceRows`
 * for why).
 *
 * Per companions plan §1/§6.5, taking a companion is "at the GM's discretion": this step is
 * always skippable, and a Beastbound player who skips it can still create one later from the
 * character sheet. The toggle below defaults off. Unlike `CompanionFormModal`, there is no submit
 * button here -- this is one step of a multi-step wizard, not a dialog -- so every change
 * (toggle, field edit, experience name edit) emits immediately via `draftChanged`, live, the same
 * way every other creation step (`TraitSelector`, `WeaponSection`, ...) reports its state to
 * `CreateCharacter` as the player edits it rather than on an explicit submit.
 *
 * The emitted draft is NOT gated on form validity -- an incomplete draft (e.g. name typed but
 * attack name still blank) is emitted as-is so navigating away and back (which destroys and
 * recreates this component, per the wizard's `@switch`) can restore it via `initialDraft` without
 * losing partially-entered work. While the box is ticked the step stays open until
 * `isCompanionDraftReady` (`utils/companion-draft.utils.ts`) accepts the draft, and `missing` says
 * what it still needs. Otherwise a half-finished companion would be dropped without a word.
 */
@Component({
  selector: 'app-companion-creator',
  imports: [ReactiveFormsModule, EntityFormField, CompanionExperienceRows],
  templateUrl: './companion-creator.html',
  styleUrl: './companion-creator.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideFlowStep(() => CompanionCreator)],
})
export class CompanionCreator implements OnInit, FlowStep {
  private readonly fb = inject(FormBuilder);

  readonly initialDraft = input<CompanionDraft | null>(null);
  readonly draftChanged = output<CompanionDraft | null>();
  /** The page hands the live draft back in, so this follows every edit. */
  readonly missing = computed(() => {
    const draft = this.initialDraft();
    if (!draft) return null;
    if (draft.hasInvalidValues) return 'Fix the companion values that show an error to continue.';

    const need = companionStillNeeds(draft);
    return need && `Give your companion ${need}, or untick "Bring a companion" to continue.`;
  });

  readonly schema = COMPANION_FORM_SCHEMA;
  readonly wantsCompanion = signal(false);

  private readonly experienceNames = signal<string[]>(emptyCompanionExperienceNames());
  readonly experienceNameList = this.experienceNames.asReadonly();

  form!: FormGroup;

  ngOnInit(): void {
    const draft = this.initialDraft();
    this.form = buildFormFromSchema(this.schema, draft ? this.toRawValues(draft) : COMPANION_FORM_DEFAULTS, this.fb);

    if (draft) {
      this.wantsCompanion.set(true);
      this.experienceNames.set(this.toExperienceNames(draft.experiences));
      // A restored form is untouched, which would hide the reason the step is still open.
      this.invalidControls().forEach(control => control.markAsTouched());
    }

    this.form.valueChanges.subscribe(() => this.emitChange());
  }

  getControl(fieldName: string) {
    return this.form.get(fieldName)!;
  }

  onToggleChanged(event: Event): void {
    this.wantsCompanion.set((event.target as HTMLInputElement).checked);
    this.emitChange();
  }

  onExperienceNamesChanged(names: string[]): void {
    this.experienceNames.set(names);
    this.emitChange();
  }

  private emitChange(): void {
    if (!this.wantsCompanion()) {
      this.draftChanged.emit(null);
      return;
    }

    const raw = this.form.getRawValue();
    this.draftChanged.emit({
      payload: {
        name: raw['name'],
        description: raw['description'] || undefined,
        evasion: raw['evasion'],
        attackName: raw['attackName'],
        attackRange: raw['attackRange'] as CompanionRange,
        damageDice: raw['damageDice'] as CompanionDiceType,
        damageType: raw['damageType'] as CompanionDamageType,
        stressMax: raw['stressMax'],
      },
      experiences: this.experienceNames().map(
        (name): Experience => ({ name, modifier: DEFAULT_EXPERIENCE_MODIFIER }),
      ),
      hasInvalidValues: this.invalidControls().length > 0,
    });
  }

  /** Controls whose value breaks a limit, leaving out required ones that are only blank. */
  private invalidControls(): AbstractControl[] {
    return Object.values(this.form.controls).filter(control => control.invalid && !control.hasError('required'));
  }

  private toRawValues(draft: CompanionDraft): Record<string, unknown> {
    return {
      name: draft.payload.name,
      description: draft.payload.description ?? '',
      evasion: draft.payload.evasion,
      attackName: draft.payload.attackName,
      attackRange: draft.payload.attackRange,
      damageDice: draft.payload.damageDice,
      damageType: draft.payload.damageType,
      stressMax: draft.payload.stressMax,
    };
  }

  private toExperienceNames(experiences: Experience[]): string[] {
    const names = experiences.map(exp => exp.name);
    return Array.from({ length: STARTING_COMPANION_EXPERIENCE_COUNT }, (_, i) => names[i] ?? '');
  }
}
