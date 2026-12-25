export type FieldKind =
  | 'text'
  | 'textarea'
  | 'number'
  | 'checkbox'
  | 'url'
  | 'enum'
  | 'entity'
  | 'entityMulti';

export type LookupKey =
  | 'expansions'
  | 'domains'
  | 'classes'
  | 'subclassPaths'
  | 'domainFeatures'
  | 'ancestryFeatures'
  | 'classFeatures'
  | 'hopeFeatures'
  | 'communityFeatures'
  | 'subclassFeatures'
  | 'beastformFeatures'
  | 'martialStanceFeatures'
  | 'costTags';

export interface LookupOption {
  id: number;
  label: string;
}

export interface BaseField {
  name: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  positive?: boolean;
  /** Rejects decimals. */
  integer?: boolean;
  helpText?: string;
  column?: 1 | 2 | 'full';
  path?: string[];
  /** The field is only shown, checked and sent while this holds for the form's values. */
  showWhen?: (value: Record<string, unknown>) => boolean;
  /** A remark on what is filled in, or null. Unlike an error, it doesn't stop a save. */
  warning?: (value: unknown) => string | null;
  /** Decides which other fields show, and is never sent. */
  formOnly?: boolean;
}

export interface EnumField extends BaseField {
  kind: 'enum';
  options: { value: string; label: string }[];
  /** Adds a first option that leaves the field empty. */
  emptyLabel?: string;
}

export interface EntityField extends BaseField {
  kind: 'entity' | 'entityMulti';
  lookup: LookupKey;
  dependsOn?: string;
  allowCreate?: boolean;
}

export type FieldDef = BaseField | EnumField | EntityField;

export interface FormSection {
  title: string;
  fields: FieldDef[];
  hint?: string;
  /** Starts closed. */
  collapsed?: boolean;
}

export interface EntityFormSchema {
  cardType: string;
  sections: FormSection[];
  previewTags?: (value: Record<string, unknown>) => string[];
  previewSubtitle?: (value: Record<string, unknown>) => string | undefined;
}
