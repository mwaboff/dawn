import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { EntityFormField } from '../../../../../../../shared/components/entity-form/entity-form-field/entity-form-field';
import { FieldDef } from '../../../../../../../shared/components/entity-form/entity-form.types';
import { SchemaForm } from '../../utils/schema-form';

/** Draws the fields of a `SchemaForm` that matter for its current values. */
@Component({
  selector: 'app-schema-fields',
  templateUrl: './schema-fields.html',
  styleUrl: './schema-fields.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, EntityFormField],
})
export class SchemaFields {
  readonly form = input.required<SchemaForm>();
  readonly idPrefix = input.required<string>();

  onToggle(title: string, event: Event): void {
    this.form().toggleSection(title, (event.target as HTMLDetailsElement).open);
  }

  /** Templates passed through an outlet lose their types. */
  asFields(fields: unknown): FieldDef[] {
    return fields as FieldDef[];
  }
}
