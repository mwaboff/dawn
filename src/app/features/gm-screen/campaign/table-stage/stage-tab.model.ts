/** A phone has the party and the countdowns as tabs too. Larger screens keep them in view. */
export type StageTabId = 'party' | 'journal' | 'rules' | 'countdowns' | 'fight';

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
  { id: 'journal', label: 'Journal' },
  { id: 'rules', label: 'Rules' },
  { id: 'fight', label: 'Fight' },
];

/** The same for the tab bar of a phone, which keeps an order of its own. */
export const PHONE_TABS: readonly StageTab[] = [
  { id: 'party', label: 'Party' },
  { id: 'rules', label: 'Rules' },
  { id: 'journal', label: 'Journal' },
  { id: 'countdowns', label: 'Countdowns' },
  { id: 'fight', label: 'Fight' },
];
