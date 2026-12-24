export type StageTabId = 'notes' | 'fight';

export interface StageTab {
  readonly id: StageTabId;
  readonly label: string;
}

/** The tabs of the GM screen, in order. Fight comes last, because most sessions have none. */
export const STAGE_TABS: readonly StageTab[] = [
  { id: 'notes', label: 'Notes' },
  { id: 'fight', label: 'Fight' },
];
