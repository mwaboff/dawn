/** The shape of the rules topics on the public rules page and on the campaign's GM screen. */

export type PanelCategory =
  | 'Rolls & Resolution'
  | 'Combat'
  | 'Conditions & Resources'
  | 'GM Moves'
  | 'Hazards & Death'
  | 'Downtime'
  | 'Tables';

/** The order in which the categories are listed. */
export const PANEL_CATEGORY_ORDER: readonly PanelCategory[] = [
  'Rolls & Resolution',
  'Combat',
  'Conditions & Resources',
  'GM Moves',
  'Hazards & Death',
  'Downtime',
  'Tables',
];

export interface GmTableBlock {
  readonly kind: 'table';
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly dense?: boolean;
  /** Takes half the width of a large screen, beside the block before or after it that does the same. */
  readonly half?: boolean;
}

/**
 * What a topic is built from. Deliberately a small closed set: the search reads each of them row by
 * row, so anything not expressible here would be invisible to it.
 */
export type GmContentBlock =
  | { kind: 'text'; paragraphs: readonly string[] }
  | { kind: 'list'; ordered?: boolean; items: readonly string[] }
  | { kind: 'keyValue'; entries: readonly { key: string; value: string }[] }
  | GmTableBlock
  | { kind: 'steps'; items: readonly { label: string; detail?: string }[] }
  | { kind: 'callout'; tone: 'hope' | 'fear' | 'neutral'; text: string };

/** One paragraph, list item, entry or table row in a topic, counted from 0. */
export interface RulePosition {
  readonly block: number;
  readonly row: number;
}

/** What is open in the rules: a topic and, when a search led to it, the row that matched. */
export interface RulePlace {
  readonly topicId: string;
  readonly position?: RulePosition;
}

export interface GmPanelDef {
  /** Stable identifier. Pinned topics are stored by it on the user's device. Never rename. */
  readonly id: string;
  readonly title: string;
  readonly category: PanelCategory;
  /** Orders the topics inside their category. Topics use 10, 20, 30... */
  readonly defaultOrder: number;
  readonly body: { readonly blocks: readonly GmContentBlock[] };
  /** Extra search terms that do not appear in the text (synonyms, page references). */
  readonly keywords?: readonly string[];
  /** The parts of a long topic, each by the block it starts at, for the "Jump to" links. */
  readonly parts?: readonly { readonly label: string; readonly block: number }[];
}
