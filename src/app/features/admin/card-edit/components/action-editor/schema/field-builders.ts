import { BaseField, EnumField } from '../../../../../../shared/components/entity-form/entity-form.types';

type Extra = Partial<Omit<BaseField, 'name' | 'label' | 'kind'>>;
type Option = EnumField['options'][number];

export function options(labels: Record<string, string>): Option[] {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}

export function enumField(
  name: string,
  label: string,
  choices: Option[],
  extra: Extra & Pick<EnumField, 'emptyLabel'> = {},
): EnumField {
  return { name, label, kind: 'enum', options: choices, ...extra };
}

/** The server cuts decimals off without saying so, so every number here must be whole. */
export function numberField(name: string, label: string, extra: Extra = {}): BaseField {
  return { name, label, kind: 'number', integer: true, ...extra };
}

export function textField(name: string, label: string, extra: Extra = {}): BaseField {
  return { name, label, kind: 'text', ...extra };
}
