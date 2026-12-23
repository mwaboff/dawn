import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  computed,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { startWith, switchMap } from 'rxjs';
import { AbstractControl, FormControl, ReactiveFormsModule } from '@angular/forms';
import { FieldDef, EnumField, EntityField } from '../entity-form.types';
import { EntitySelect } from '../entity-select/entity-select';
import { EntityMultiSelect } from '../entity-multi-select/entity-multi-select';

const FIELD_ERROR_MESSAGES: Record<string, (field: FieldDef, err: unknown) => string> = {
  required: (f) => `${f.label} is required.`,
  maxlength: (f, err) => `${f.label} must be ${(err as { requiredLength: number }).requiredLength} characters or fewer.`,
  min: (f, err) => `${f.label} must be at least ${(err as { min: number }).min}.`,
  max: (f, err) => `${f.label} must be at most ${(err as { max: number }).max}.`,
  pattern: (f) => `${f.label} must be a valid URL.`,
  integer: (f) => `${f.label} must be a whole number.`,
  positive: (f) => `${f.label} must be greater than 0.`,
  backend: (_f, err) => String(err),
};

const ERROR_PRIORITY = ['required', 'maxlength', 'integer', 'min', 'max', 'pattern', 'positive', 'backend'];

@Component({
  selector: 'app-entity-form-field',
  imports: [ReactiveFormsModule, EntitySelect, EntityMultiSelect],
  templateUrl: './entity-form-field.html',
  styleUrl: './entity-form-field.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntityFormField {
  readonly field = input.required<FieldDef>();
  readonly control = input.required<AbstractControl>();
  readonly submitted = input<boolean>(false);
  readonly dependsOnControl = input<FormControl<number | null> | undefined>(undefined);
  /** Keeps ids unique when a page draws the same field more than once. */
  readonly idPrefix = input('');

  readonly createRequested = output<void>();

  readonly fieldId = computed(() => this.idPrefix() + this.field().name);

  /** The ids of the help and error text, for screen readers. */
  readonly describedBy = computed(() => {
    const ids = [
      this.field().helpText && `${this.fieldId()}-help`,
      this.warning() && `${this.fieldId()}-warning`,
      this.showError() && `${this.fieldId()}-error`,
    ];
    return ids.filter(Boolean).join(' ') || null;
  });

  readonly columnClass = computed(() => {
    const col = this.field().column;
    if (col === 1) return 'form-group--col-1';
    if (col === 2) return 'form-group--col-2';
    if (col === 'full') return 'form-group--full';
    return '';
  });

  /**
   * Validity, dirtiness and touched-ness are none of them signal-backed, so a `computed` reading
   * only `control()` would cache its first answer and never notice a field going bad. `events` is
   * the one stream that covers all three: `statusChanges` alone misses blur, because marking a
   * control touched does not change its status, so an already-invalid field that the user blurred
   * showed no error at all.
   */
  private readonly controlEvent = toSignal(
    toObservable(this.control).pipe(switchMap(ctrl => ctrl.events.pipe(startWith(null)))),
  );

  readonly showError = computed(() => {
    // Read every signal dependency up front: `&&` would short-circuit past `submitted()` while a
    // field is still valid, and the computed would then never re-run when it is submitted.
    const submitted = this.submitted();
    this.controlEvent();
    const ctrl = this.control();
    return ctrl.invalid && (ctrl.dirty || ctrl.touched || submitted);
  });

  readonly warning = computed(() => {
    this.controlEvent();
    return this.field().warning?.(this.control().value) ?? null;
  });

  readonly errorMessage = computed(() => {
    this.controlEvent();
    const ctrl = this.control();
    const errors = ctrl.errors;
    if (!errors) return '';
    for (const key of ERROR_PRIORITY) {
      if (key in errors) {
        return FIELD_ERROR_MESSAGES[key](this.field(), errors[key]);
      }
    }
    return '';
  });

  readonly enumOptions = computed(() => {
    const f = this.field();
    if (f.kind === 'enum') return (f as EnumField).options;
    return [];
  });

  readonly emptyLabel = computed(() => {
    const f = this.field();
    return f.kind === 'enum' ? (f as EnumField).emptyLabel : undefined;
  });

  readonly entityLookup = computed(() => {
    const f = this.field();
    if (f.kind === 'entity' || f.kind === 'entityMulti') return (f as EntityField).lookup;
    return 'expansions' as const;
  });

  readonly entityAllowCreate = computed(() => {
    const f = this.field();
    if (f.kind === 'entity') return (f as EntityField).allowCreate ?? false;
    return false;
  });

  asFormControl(): FormControl {
    return this.control() as FormControl;
  }

  asFormArrayControl(): FormControl<number[]> {
    return this.control() as FormControl<number[]>;
  }

  onCreateRequested(): void {
    this.createRequested.emit();
  }
}
