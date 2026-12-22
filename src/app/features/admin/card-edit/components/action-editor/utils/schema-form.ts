import { computed, signal } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup } from '@angular/forms';
import {
  EntityFormSchema,
  EnumField,
  FieldDef,
  FormSection,
} from '../../../../../../shared/components/entity-form/entity-form.types';
import {
  buildFormFromSchema,
  buildFullPayload,
  disableHiddenFields,
  fieldPath,
  getAllFields,
} from '../../../../../../shared/components/entity-form/entity-form.utils';
import { titleCase } from '../../../../../../shared/utils/text.utils';

/** A form drawn from a schema: an action, one step or one material. */
export class SchemaForm {
  readonly schema: EntityFormSchema;
  /** Set once the admin has tried to save, to show errors on fields they never touched. */
  readonly submitted = signal(false);
  readonly openSections = signal<ReadonlySet<string>>(new Set());

  private readonly group: FormGroup;
  private readonly changes = signal(0);

  /** The sections and fields to draw for the current values. */
  readonly sections = computed<FormSection[]>(() => {
    this.changes();
    return this.schema.sections
      .map(section => ({ ...section, fields: section.fields.filter(field => this.control(field).enabled) }))
      .filter(section => section.fields.length > 0);
  });

  readonly payload = computed<Record<string, unknown>>(() => {
    this.changes();
    return { ...this.unshown, ...buildFullPayload(this.schema, this.group) };
  });

  readonly complete = computed(() => {
    this.changes();
    return this.group.valid;
  });

  /** @param unshown what to send along as it came, because no field shows it */
  constructor(schema: EntityFormSchema, values: object, private readonly unshown: object = {}) {
    const raw = values as Record<string, unknown>;
    this.group = buildFormFromSchema(schema, raw, new FormBuilder());
    this.schema = withCurrentValues(schema, this.group);
    disableHiddenFields(this.schema, this.group);
    // Ends with the form, which nothing else holds on to.
    this.group.valueChanges.subscribe(() => {
      disableHiddenFields(this.schema, this.group);
      this.changes.update(n => n + 1);
    });
  }

  control(field: FieldDef): AbstractControl {
    return this.group.controls[field.name];
  }

  toggleSection(title: string, open: boolean): void {
    this.openSections.update(titles => new Set(open ? [...titles, title] : [...titles].filter(t => t !== title)));
  }

  /** Marks every missing or wrong field. An earlier answer from the server no longer counts. */
  validate(): boolean {
    this.submitted.set(true);
    for (const section of this.sections()) {
      for (const field of section.fields) {
        this.control(field).updateValueAndValidity({ emitEvent: false });
        if (this.control(field).invalid) this.reveal(section);
      }
    }
    this.changes.update(n => n + 1);
    return this.group.valid;
  }

  /** Shows a server error beside the visible field it is about. False if there is none. */
  showError(path: string, message: string): boolean {
    const isAbout = (test: (fieldPath: string) => boolean) => (field: FieldDef) => test(fieldPath(field).join('.'));
    for (const matches of [isAbout(p => p === path), isAbout(p => p.startsWith(path))]) {
      const section = this.sections().find(({ fields }) => fields.some(matches));
      const field = section?.fields.find(matches);
      if (section && field) {
        this.submitted.set(true);
        this.control(field).setErrors({ backend: message });
        this.reveal(section);
        this.changes.update(n => n + 1);
        return true;
      }
    }
    return false;
  }

  private reveal(section: FormSection): void {
    if (section.collapsed) this.toggleSection(section.title, true);
  }
}

/** Keeps a value the list doesn't offer, such as one an import wrote, as an option of its own. */
function withCurrentValues(schema: EntityFormSchema, form: FormGroup): EntityFormSchema {
  const withCurrent = (field: FieldDef): FieldDef => {
    const value = form.controls[field.name].value;
    const { options } = field as EnumField;
    if (field.kind !== 'enum' || !value || options.some(option => option.value === value)) return field;
    return { ...field, options: [...options, { value, label: titleCase(value) }] };
  };
  return {
    ...schema,
    sections: schema.sections.map(section => ({ ...section, fields: section.fields.map(withCurrent) })),
  };
}

/** The values that no field of the schema shows, apart from the `handled` ones, which something else does. */
export function unshownValues(schema: EntityFormSchema, values: object, handled: string[] = []): object {
  const shown = new Set([...handled, ...getAllFields(schema).map(field => fieldPath(field)[0])]);
  return Object.fromEntries(Object.entries(values).filter(([key]) => !shown.has(key)));
}
