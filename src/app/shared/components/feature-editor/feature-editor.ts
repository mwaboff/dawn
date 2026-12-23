import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ChangeDetectionStrategy,
  TemplateRef,
  signal,
  input,
  output,
  effect,
  inject,
  DestroyRef,
  computed,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, FormGroup } from '@angular/forms';
import { RawFeatureResponse, FeatureUpdateRequest, FeatureInput } from '../../models/feature-api.model';
import { CostTagLookupService, CostTagFull } from '../../services/cost-tag-lookup.service';
import {
  FeatureType,
  FEATURE_TYPE_LABELS,
  defaultFeatureTypeForCard,
} from '../../models/feature-type.model';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';

const MODIFIER_TARGETS = [
  'AGILITY', 'STRENGTH', 'FINESSE', 'INSTINCT', 'PRESENCE', 'KNOWLEDGE',
  'EVASION', 'MAJOR_DAMAGE_THRESHOLD', 'SEVERE_DAMAGE_THRESHOLD',
  'HIT_POINT_MAX', 'STRESS_MAX', 'HOPE_MAX', 'ARMOR_MAX', 'GOLD',
  'ATTACK_ROLL', 'DAMAGE_ROLL', 'PRIMARY_DAMAGE_ROLL', 'ARMOR_SCORE',
  'BONUS_DOMAIN_CARD_SELECTIONS',
  'BONUS_EXPERIENCE_MODIFIER',
] as const;

const MODIFIER_OPERATIONS = ['ADD', 'SET', 'MULTIPLY'] as const;
const COST_TAG_CATEGORIES = ['COST', 'LIMITATION', 'TIMING'] as const;

/** A feature row plus its position in the flat feature list, which is how mutations address it. */
export interface FeatureRow {
  feature: EditableFeature;
  index: number;
}

export interface FeatureGroup {
  label: string;
  rows: FeatureRow[];
}

export interface EditableFeature {
  id: number;
  isNew: boolean;
  pristine: RawFeatureResponse;
  form: FormGroup;
  expanded: boolean;
  costTags: { label: string; category: string }[];
  modifiers: { target: string; operation: string; value: number }[];
  tagsDirty: boolean;
  modifiersDirty: boolean;
  showAddTag: boolean;
  showAddModifier: boolean;
  addTagForm: FormGroup;
  addModifierForm: FormGroup;
}

@Component({
  selector: 'app-feature-editor',
  templateUrl: './feature-editor.html',
  styleUrl: './feature-editor.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, ReactiveFormsModule, ConfirmDialog],
})
export class FeatureEditor {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly costTagLookupService = inject(CostTagLookupService);

  readonly features = input<RawFeatureResponse[]>([]);
  readonly saving = input<boolean>(false);
  readonly groupByType = input<boolean>(false);
  readonly cardType = input<string>('');
  /** Sourcebook new features inherit from the card being edited; null for homebrew. */
  readonly expansionId = input<number | null>(null);
  /** Drawn under each open feature, for what only one kind of page edits. Nothing by default. */
  readonly extraContent = input<TemplateRef<{ $implicit: EditableFeature }> | null>(null);

  readonly featureDirtyChanged = output<void>();
  readonly deleteFeature = output<number>();

  readonly pendingDeleteId = signal<number | null>(null);
  readonly confirmingDeleteId = signal<number | null>(null);
  readonly deletingId = signal<number | null>(null);

  private readonly editableFeatures = signal<EditableFeature[]>([]);
  readonly availableCostTags = signal<CostTagFull[]>([]);

  private readonly featureTypeLabels: Record<string, string> = {
    HOPE: 'Hope Features',
    CLASS: 'Class Features',
  };

  readonly modifierTargets = MODIFIER_TARGETS;
  readonly modifierOperations = MODIFIER_OPERATIONS;
  readonly costTagCategories = COST_TAG_CATEGORIES;

  readonly featureTypeOptions = computed(() =>
    (Object.keys(FEATURE_TYPE_LABELS) as FeatureType[]).map(value => ({
      value,
      label: FEATURE_TYPE_LABELS[value],
    })),
  );

  constructor() {
    effect(() => this.populateFeatures(this.features()));
    this.costTagLookupService.listFull()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(tags => this.availableCostTags.set(tags));
  }

  getEditableFeatures(): EditableFeature[] {
    return this.editableFeatures();
  }

  /**
   * The rows to render, grouped for display but each carrying its position in the flat
   * `editableFeatures` list.
   *
   * The index is bundled here rather than looked up per row because every mutation on a row
   * addresses it by that position. Doing it the other way round -- an `indexOf` helper called from
   * the template -- meant seven linear scans per feature per change-detection pass, one of them
   * inside the `track` expression, so a twenty-feature card ran ~2,800 comparisons per pass.
   *
   * Deliberately still a method and not a `computed()`: the grouping key comes from each row's
   * `featureType` form control, which is not signal-backed, so a computed would cache the first
   * grouping and never notice a row changing type.
   */
  getFeatureGroups(): FeatureGroup[] {
    const all = this.editableFeatures();
    const rows = all.map((feature, index) => ({ feature, index }));
    if (!this.groupByType() || all.length === 0) return [{ label: 'Features', rows }];

    const groups = new Map<string, FeatureRow[]>();
    for (const row of rows) {
      const type = row.feature.form.getRawValue().featureType ?? 'OTHER';
      if (!groups.has(type)) groups.set(type, []);
      groups.get(type)!.push(row);
    }
    return Array.from(groups.entries()).map(([type, groupRows]) => ({
      label: this.featureTypeLabels[type] ?? type,
      rows: groupRows,
    }));
  }

  getDirtyFeatures(): EditableFeature[] {
    return this.editableFeatures().filter(f => this.isDirty(f));
  }

  getDraftFeatures(): EditableFeature[] {
    return this.editableFeatures().filter(f => f.isNew);
  }

  getExistingDirtyFeatures(): EditableFeature[] {
    return this.editableFeatures().filter(f => !f.isNew && this.isDirty(f));
  }

  isDirty(feature: EditableFeature): boolean {
    if (feature.isNew) return true;
    return feature.form.dirty || feature.tagsDirty || feature.modifiersDirty;
  }

  buildFeaturePayload(feature: EditableFeature): FeatureUpdateRequest {
    const fv = feature.form.getRawValue();
    return {
      name: fv.name,
      description: fv.description,
      featureType: fv.featureType,
      expansionId: feature.pristine.expansionId,
      costTags: feature.costTags,
      modifiers: feature.modifiers,
    };
  }

  buildNewFeaturePayload(feature: EditableFeature): FeatureInput {
    const fv = feature.form.getRawValue();
    return {
      name: fv.name,
      description: fv.description,
      featureType: fv.featureType,
      expansionId: this.expansionId(),
      costTags: feature.costTags,
      modifiers: feature.modifiers,
    };
  }

  addDraft(): void {
    const defaultType = defaultFeatureTypeForCard(this.cardType());
    const form = this.fb.nonNullable.group({
      name: [''],
      description: [''],
      featureType: [defaultType as FeatureType],
    });
    form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.featureDirtyChanged.emit());

    const pristine: RawFeatureResponse = {
      id: 0,
      name: '',
      description: '',
      featureType: defaultType,
      expansionId: this.expansionId(),
      costTagIds: [],
      modifierIds: [],
      costTags: [],
      modifiers: [],
    };

    const draft: EditableFeature = {
      id: 0,
      isNew: true,
      pristine,
      form,
      expanded: true,
      costTags: [],
      modifiers: [],
      tagsDirty: false,
      modifiersDirty: false,
      showAddTag: false,
      showAddModifier: false,
      addTagForm: this.fb.group({ newLabel: [''], newCategory: ['COST'] }),
      addModifierForm: this.fb.group({ target: ['AGILITY'], operation: ['ADD'], value: [0] }),
    };

    this.editableFeatures.update(fs => [draft, ...fs]);
    this.featureDirtyChanged.emit();
  }

  discardDraft(index: number): void {
    const current = this.editableFeatures();
    if (index < 0 || index >= current.length) return;
    if (!current[index].isNew) return;
    this.editableFeatures.update(fs => fs.filter((_, i) => i !== index));
    this.featureDirtyChanged.emit();
  }

  toggleFeature(index: number): void {
    this.editableFeatures.update(fs =>
      fs.map((f, i) => i === index ? { ...f, expanded: !f.expanded } : f)
    );
  }

  /** Why the server refused a field, once a page has put its answer on the feature's form. */
  serverError(feature: EditableFeature, field: 'name' | 'description' | 'featureType'): string | null {
    return feature.form.get(field)?.errors?.['backend'] ?? null;
  }

  expandFeatures(ids: number[]): void {
    this.editableFeatures.update(fs => fs.map(f => (ids.includes(f.id) ? { ...f, expanded: true } : f)));
  }

  toggleAddTag(index: number): void {
    this.editableFeatures.update(fs =>
      fs.map((f, i) => i === index ? { ...f, showAddTag: !f.showAddTag } : f)
    );
  }

  onTagLabelInput(featureIndex: number, value: string): void {
    const match = this.availableCostTags().find(t => t.label.toLowerCase() === value.trim().toLowerCase());
    if (match) {
      this.editableFeatures()[featureIndex].addTagForm.patchValue({ newCategory: match.category });
    }
  }

  toggleAddModifier(index: number): void {
    this.editableFeatures.update(fs =>
      fs.map((f, i) => i === index ? { ...f, showAddModifier: !f.showAddModifier } : f)
    );
  }

  addCostTag(featureIndex: number): void {
    const feature = this.editableFeatures()[featureIndex];
    const v = feature.addTagForm.getRawValue() as { newLabel: string; newCategory: string };
    const label = v.newLabel.trim();
    if (!label) return;

    const existingMatch = this.availableCostTags().find(t => t.label.toLowerCase() === label.toLowerCase());
    const category = existingMatch ? existingMatch.category : v.newCategory;
    const tag = { label: existingMatch ? existingMatch.label : label, category };

    if (feature.costTags.some(t => t.label.toLowerCase() === tag.label.toLowerCase())) return;

    this.editableFeatures.update(fs => fs.map((f, i) =>
      i !== featureIndex ? f : { ...f, costTags: [...f.costTags, tag], tagsDirty: true, showAddTag: false }
    ));
    feature.addTagForm.reset({ newLabel: '', newCategory: 'COST' });
    this.featureDirtyChanged.emit();
  }

  removeCostTag(featureIndex: number, tagIndex: number): void {
    this.editableFeatures.update(fs => fs.map((f, i) =>
      i !== featureIndex ? f : { ...f, costTags: f.costTags.filter((_, ti) => ti !== tagIndex), tagsDirty: true }
    ));
    this.featureDirtyChanged.emit();
  }

  addModifier(featureIndex: number): void {
    const feature = this.editableFeatures()[featureIndex];
    const v = feature.addModifierForm.getRawValue() as { target: string; operation: string; value: number | null };
    if (v.value === null || v.value === undefined) return;
    const mod = { target: v.target, operation: v.operation, value: v.value };
    this.editableFeatures.update(fs => fs.map((f, i) =>
      i !== featureIndex ? f : { ...f, modifiers: [...f.modifiers, mod], modifiersDirty: true, showAddModifier: false }
    ));
    this.featureDirtyChanged.emit();
  }

  removeModifier(featureIndex: number, modIndex: number): void {
    this.editableFeatures.update(fs => fs.map((f, i) =>
      i !== featureIndex ? f : { ...f, modifiers: f.modifiers.filter((_, mi) => mi !== modIndex), modifiersDirty: true }
    ));
    this.featureDirtyChanged.emit();
  }

  onDeleteFeatureClick(event: Event, id: number): void {
    event.stopPropagation();
    this.pendingDeleteId.set(id);
  }

  onInlineDeleteConfirm(event: Event): void {
    event.stopPropagation();
    this.confirmingDeleteId.set(this.pendingDeleteId());
  }

  onInlineDeleteCancel(event: Event): void {
    event.stopPropagation();
    this.pendingDeleteId.set(null);
  }

  onConfirmDelete(): void {
    const id = this.confirmingDeleteId();
    if (id !== null) {
      this.deletingId.set(id);
      this.deleteFeature.emit(id);
    }
  }

  onCancelDelete(): void {
    this.confirmingDeleteId.set(null);
    this.pendingDeleteId.set(null);
  }

  resetDeleteState(): void {
    this.pendingDeleteId.set(null);
    this.confirmingDeleteId.set(null);
    this.deletingId.set(null);
  }

  private populateFeatures(rawFeatures: RawFeatureResponse[]): void {
    this.editableFeatures.set(rawFeatures.map(f => {
      const form = this.fb.nonNullable.group({
        name: [f.name],
        description: [f.description],
        featureType: [f.featureType as FeatureType],
      });
      form.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.featureDirtyChanged.emit());
      return {
        id: f.id,
        isNew: false,
        pristine: { ...f },
        form,
        expanded: false,
        costTags: (f.costTags ?? []).map(t => ({ label: t.label, category: t.category })),
        modifiers: (f.modifiers ?? []).map(m => ({ target: m.target, operation: m.operation, value: m.value })),
        tagsDirty: false,
        modifiersDirty: false,
        showAddTag: false,
        showAddModifier: false,
        addTagForm: this.fb.group({ newLabel: [''], newCategory: ['COST'] }),
        addModifierForm: this.fb.group({ target: ['AGILITY'], operation: ['ADD'], value: [0] }),
      };
    }));
  }
}
