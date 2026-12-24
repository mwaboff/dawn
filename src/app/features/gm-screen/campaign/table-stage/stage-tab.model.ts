export type StageTabId = 'notes' | 'rules' | 'fight';

export interface StageTab {
  readonly id: StageTabId;
  readonly label: string;
}

/** A few words behind the name of a tab, such as "Fight, 1 in progress". */
export interface StageTabMark {
  readonly text: string;
  readonly isProblem: boolean;
}

export type StageTabMarks = Partial<Record<StageTabId, StageTabMark>>;

/** The tabs of the GM screen, in the order they have until the GM moves them. Fight is last: most sessions have none. */
export const STAGE_TABS: readonly StageTab[] = [
  { id: 'notes', label: 'Notes' },
  { id: 'rules', label: 'Rules' },
  { id: 'fight', label: 'Fight' },
];
