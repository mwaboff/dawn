import {
  Component,
  ChangeDetectionStrategy,
  signal,
  computed,
  inject,
  DestroyRef,
  OnInit,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, FormGroup, AbstractControl, FormControl } from '@angular/forms';
import { forkJoin, Observable, tap } from 'rxjs';
import { AdminCardService } from '../../../shared/services/admin-card.service';
import { FeatureEditService } from '../../../shared/services/feature-edit.service';
import { ChangeKeeper, UnsavedChanges, namedByKeeper } from '../../../shared/services/unsaved-changes.service';
import { RawCardResponse } from '../models/admin-api.model';
import { RawFeatureResponse, FeatureInput } from '../../../shared/models/feature-api.model';
import { EditableFeature } from '../../../shared/components/feature-editor/feature-editor';
import { EntityCardData } from '../../../shared/components/entity-card/entity-card.model';
import { CARD_EDIT_SCHEMAS } from './schema/card-edit-schema';
import { EntityFormSchema, EntityField, FieldDef } from '../../../shared/components/entity-form/entity-form.types';
import { buildFormFromSchema, buildPayloadFromSchema, applyBackendErrors } from '../../../shared/components/entity-form/entity-form.utils';
import { ENTITY_FORM_LOOKUP } from '../../../shared/components/entity-form/entity-form-lookup.token';
import { buildPreviewEntityCard } from './utils/card-preview.utils';
import { AdminLookupService } from './services/admin-lookup.service';
import { CardEditToolbar } from './components/card-edit-toolbar/card-edit-toolbar';
import { EntityFormField } from '../../../shared/components/entity-form/entity-form-field/entity-form-field';
import { FeatureEditor } from '../../../shared/components/feature-editor/feature-editor';
import { CardEditPreview } from './components/card-edit-preview/card-edit-preview';
import { AddExpansionDialog } from './components/add-expansion-dialog/add-expansion-dialog';
import { ExpansionOption } from '../../../shared/models/expansion-api.model';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { ActionEditor } from './components/action-editor/action-editor';
import { ActionDrafts } from './services/action-drafts.service';

const FALLBACK_SCHEMA: EntityFormSchema = {
  cardType: 'unknown',
  sections: [
    {
      title: 'Basics',
      fields: [
        { name: 'name', label: 'Name', kind: 'text', required: true, maxLength: 200, column: 'full' },
        { name: 'description', label: 'Description', kind: 'textarea', column: 'full' },
        { name: 'expansionId', label: 'Expansion', kind: 'entity', lookup: 'expansions', required: true, allowCreate: true, column: 1 } as FieldDef,
      ],
    },
  ],
  previewTags: () => [],
};

@Component({
  selector: 'app-card-edit',
  templateUrl: './card-edit.html',
  styleUrl: './card-edit.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, CardEditToolbar, EntityFormField, FeatureEditor, CardEditPreview, AddExpansionDialog, ActionEditor, ConfirmDialog],
  providers: [{ provide: ENTITY_FORM_LOOKUP, useExisting: AdminLookupService }, ActionDrafts],
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class CardEdit implements ChangeKeeper, OnInit, HoldsChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly adminCardService = inject(AdminCardService);
  private readonly featureEditService = inject(FeatureEditService);
  private readonly adminLookupService = inject(AdminLookupService);
  private readonly actionDrafts = inject(ActionDrafts);

  private readonly featuresRef = viewChild<FeatureEditor>('featuresRef');

  readonly cardType = signal('');
  readonly cardId = signal(0);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly error = signal('');
  readonly saveSuccess = signal(false);
  readonly submitted = signal(false);
  readonly addExpansionOpen = signal(false);
  readonly confirmingDeletions = signal(false);
  /** Set while the admin is asked whether to leave with unsaved changes. */
  readonly answerLeaving = signal<((leave: boolean) => void) | null>(null);
  readonly rawCard = signal<RawCardResponse | null>(null);
  readonly rawFeatures = signal<RawFeatureResponse[]>([]);
  private readonly formVersion = signal(0);

  cardForm!: FormGroup;

  readonly schema = computed<EntityFormSchema>(() => CARD_EDIT_SCHEMAS[this.cardType()] ?? FALLBACK_SCHEMA);

  readonly previewCard = computed<EntityCardData | null>(() => {
    this.formVersion();
    const raw = this.rawCard();
    if (!raw || !this.cardForm) return null;

    const features = this.featuresRef()?.getEditableFeatures().map(f => {
      const fv = f.form.getRawValue();
      return {
        id: f.id,
        name: fv.name ?? '',
        description: fv.description ?? '',
        subtitle: fv.featureType ?? '',
        tags: (f.pristine.costTags ?? []).map((t: { label: string }) => t.label.toUpperCase()),
      };
    }) ?? [];

    return buildPreviewEntityCard(this.schema(), this.cardForm.getRawValue(), raw, features);
  });

  readonly hasPendingChanges = computed(() => {
    this.formVersion();
    if (this.cardForm?.dirty || this.actionDrafts.dirty()) return true;
    return (this.featuresRef()?.getDirtyFeatures().length ?? 0) > 0;
  });

  readonly deletionWarning = computed(() => {
    const count = this.actionDrafts.deletions();
    return count === 1
      ? 'This removes 1 action for every player who has the card, along with what they saved for it, such as spent uses. It can\'t be undone.'
      : `This removes ${count} actions for every player who has the card, along with what they saved for them, such as spent uses. It can't be undone.`;
  });

  constructor() {
    inject(UnsavedChanges).watch(this);
  }

  ngOnInit(): void {
    this.cardForm = this.fb.nonNullable.group({ name: [''], description: [''] });

    const params = this.route.snapshot.params;
    this.cardType.set(params['cardType']);
    this.cardId.set(Number(params['id']));
    this.loadCard();
  }

  getDependsOnControl(field: FieldDef): FormControl<number | null> | undefined {
    if ((field.kind === 'entity' || field.kind === 'entityMulti') && (field as EntityField).dependsOn) {
      const dep = (field as EntityField).dependsOn!;
      const ctrl = this.cardForm?.get(dep);
      return ctrl ? ctrl as FormControl<number | null> : undefined;
    }
    return undefined;
  }

  getControl(fieldName: string): AbstractControl {
    return this.cardForm.get(fieldName)!;
  }

  /**
   * A subclass's `srd` flag is derived entirely from its subclass path
   * (`subclass_paths.srd`) so that a path and its 3 subclass cards can never
   * disagree -- the path is the only writable copy. This identifies the one
   * field, on the one card type, that renders as a disabled cross-reference
   * instead of the normal editable checkbox.
   */
  isDerivedSubclassSrdField(field: FieldDef): boolean {
    return field.name === 'srd' && this.cardType() === 'subclass';
  }

  subclassPathLink(): (string | number)[] | null {
    const pathId = this.cardForm.get('subclassPathId')?.value;
    return pathId ? ['/admin/cards', 'subclassPath', pathId] : null;
  }

  bumpFormVersion(): void {
    this.formVersion.update(v => v + 1);
  }

  canLeave(): boolean | Promise<boolean> {
    // A deleted card has nothing left to save.
    if (!this.rawCard() || !this.hasPendingChanges()) return true;
    return new Promise(resolve => this.answerLeaving.set(resolve));
  }

  readonly about = () => 'card form';

  isSaving(): boolean {
    return this.saving();
  }

  /** Empty once the form is left: the admin was asked then. */
  unsavedText(): string {
    return this.rawCard() && this.hasPendingChanges() && !this.destroyRef.destroyed ? 'Changes to this card' : '';
  }

  onLeavingAnswered(leave: boolean): void {
    this.answerLeaving()?.(leave);
    this.answerLeaving.set(null);
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasPendingChanges()) event.preventDefault();
  }

  onSave(): void {
    if (this.actionDrafts.deletions() > 0) this.confirmingDeletions.set(true);
    else this.saveAll();
  }

  /** Actions go first: a feature can only stop being a domain feature once its actions are gone. */
  saveAll(): void {
    this.confirmingDeletions.set(false);
    this.saving.set(true);
    this.saveSuccess.set(false);
    this.error.set('');
    const savesActions = this.actionDrafts.dirty();

    this.actionDrafts.save()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(failed => {
        if (failed.length === 0) {
          this.saveCardAndFeatures(savesActions);
          return;
        }
        this.saving.set(false);
        this.error.set('Not saved. See the actions below.');
        this.featuresRef()?.expandFeatures(failed);
      });
  }

  private saveCardAndFeatures(savedActions: boolean): void {
    this.submitted.set(true);

    const saves: Observable<unknown>[] = [];
    let refused: EditableFeature | undefined;
    const featuresComp = this.featuresRef();
    const drafts = featuresComp?.getDraftFeatures() ?? [];
    const extras = this.buildDraftsExtras(featuresComp, drafts);

    if (this.cardForm.dirty || drafts.length > 0) {
      saves.push(this.adminCardService.updateCard(
        this.cardType(), this.cardId(),
        buildPayloadFromSchema(this.schema(), this.cardForm, extras),
      ));
    }

    if (featuresComp) {
      for (const feature of featuresComp.getExistingDirtyFeatures()) {
        saves.push(this.featureEditService.updateFeature(feature.id, featuresComp.buildFeaturePayload(feature)).pipe(
          tap({ error: () => (refused = feature) }),
        ));
      }
    }

    if (saves.length === 0) {
      this.saving.set(false);
      this.saveSuccess.set(savedActions);
      return;
    }

    namedByKeeper(forkJoin(saves))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saveSuccess.set(true);
          this.loadCard();
        },
        error: (err) => {
          this.saving.set(false);
          const errorBody = err?.error;
          const banner = refused
            ? applyBackendErrors(refused.form, errorBody)
            : applyBackendErrors(this.cardForm, errorBody, this.schema());
          const hasFieldErrors = !!(
            errorBody
            && errorBody['fieldErrors']
            && typeof errorBody['fieldErrors'] === 'object'
            && Object.keys(errorBody['fieldErrors']).length > 0
          );
          if (refused) featuresComp?.expandFeatures([refused.id]);
          const pointer = refused ? 'Not saved. See the marked feature below.' : '';
          this.error.set(banner ?? (hasFieldErrors ? pointer : 'Save failed. Please try again.'));
        },
      });
  }

  onDelete(): void {
    this.deleting.set(true);
    this.error.set('');
    this.adminCardService.deleteCard(this.cardType(), this.cardId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleting.set(false);
          this.rawCard.set(null);
          this.router.navigate(['/admin/cards']);
        },
        error: (err) => {
          this.deleting.set(false);
          this.error.set(err?.error?.message ?? 'Delete failed. Please try again.');
        },
      });
  }

  onDeleteFeature(id: number): void {
    this.error.set('');
    this.featureEditService.deleteFeature(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.featuresRef()?.resetDeleteState();
          this.actionDrafts.discard(id);
          this.loadCard();
        },
        error: (err) => {
          this.featuresRef()?.resetDeleteState();
          this.error.set(err?.error?.message ?? 'Delete feature failed. Please try again.');
        },
      });
  }

  onBack(): void {
    this.router.navigate(['/admin/cards']);
  }

  openAddExpansionDialog(): void {
    this.addExpansionOpen.set(true);
  }

  closeAddExpansionDialog(): void {
    this.addExpansionOpen.set(false);
  }

  onAddExpansionCreated(option: ExpansionOption): void {
    this.cardForm.get('expansionId')?.setValue(option.id);
    this.cardForm.get('expansionId')?.markAsDirty();
    this.adminLookupService.invalidate('expansions');
    this.addExpansionOpen.set(false);
  }

  private buildDraftsExtras(
    featuresComp: FeatureEditor | undefined,
    drafts: EditableFeature[],
  ): Record<string, unknown> | undefined {
    if (!featuresComp || drafts.length === 0) return undefined;
    const newPayloads = drafts.map(d => featuresComp.buildNewFeaturePayload(d));
    const existing = this.rawFeatures();

    if (this.cardType() === 'class') {
      const hopeFeatureIds: number[] = [];
      const classFeatureIds: number[] = [];
      for (const f of existing) {
        if (f.featureType === 'HOPE') hopeFeatureIds.push(f.id);
        else classFeatureIds.push(f.id);
      }
      const hopeFeatures: FeatureInput[] = [];
      const classFeatures: FeatureInput[] = [];
      for (const p of newPayloads) {
        if (p.featureType === 'HOPE') hopeFeatures.push(p);
        else classFeatures.push(p);
      }
      return {
        hopeFeatureIds,
        classFeatureIds,
        hopeFeatures,
        classFeatures,
      };
    }

    return {
      featureIds: existing.map(f => f.id),
      features: newPayloads,
    };
  }

  private extractFeatures(raw: RawCardResponse): RawFeatureResponse[] {
    if (raw.features?.length) return raw.features;
    const hope = (raw['hopeFeatures'] as RawFeatureResponse[] | undefined) ?? [];
    const cls = (raw['classFeatures'] as RawFeatureResponse[] | undefined) ?? [];
    if (hope.length || cls.length) return [...hope, ...cls];
    return [];
  }

  private loadCard(): void {
    this.loading.set(true);
    this.error.set('');

    const expand = this.cardType() === 'class'
      ? 'classFeatures,hopeFeatures,costTags,modifiers,expansion'
      : 'features,costTags,modifiers,expansion';

    this.adminCardService
      .getCard(this.cardType(), this.cardId(), expand)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const raw = response as RawCardResponse;
          this.rawCard.set(raw);
          this.rawFeatures.set(this.extractFeatures(raw));
          this.cardForm = buildFormFromSchema(this.schema(), raw, this.fb);
          // Read-only cross-reference to the subclass path's srd flag -- never sent in the
          // payload, since buildPayloadFromSchema only includes dirty controls and a disabled
          // control can never become dirty.
          if (this.cardType() === 'subclass') {
            this.cardForm.get('srd')?.disable();
          }
          this.cardForm.valueChanges
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => this.formVersion.update(v => v + 1));
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Failed to load card.');
          this.loading.set(false);
        },
      });
  }
}
