import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';

import { AudienceMark } from '../audience/audience-mark';
import { Unsure } from '../audience/part-readers';
import {
  AnyJournalIndex, JOURNAL_SECTIONS, JournalEntry, JournalSectionId, entriesOf, findPage, playersOf, runningSession, sectionOfKind,
} from '../journal-contents';
import { JournalDot } from '../journal-dot/journal-dot';
import { JournalSpot } from '../journal-place';
import { JournalRow } from '../journal-row/journal-row';
import { rowOfRunning } from '../session/session-days';

/** Everything in the Journal by section. Beside an open page the section it belongs to shows its things. */
@Component({
  selector: 'app-journal-list',
  imports: [AudienceMark, JournalDot, JournalRow],
  templateUrl: './journal-list.html',
  styleUrl: './journal-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JournalList {
  /** Null while there is nothing but the notes. */
  readonly index = input.required<AnyJournalIndex | null>();
  /** What is open beside the list. Null where the list stands alone. */
  readonly beside = input<JournalSpot | null>(null);
  /** The GM's own notes have a row, with `mark` beside it. */
  readonly notes = input<{ readonly mark?: string }>();
  /** Off where "Tonight" stands above the list already. */
  readonly hasTonight = input(true);
  /** The number of the session that the GM can start with the button here. */
  readonly nextSession = input<number | null>(null);
  /** The pages of which it isn't sure who sees them. */
  readonly unsure = input<ReadonlyMap<string, Unsure>>(new Map());

  /** Without it a character that has no page is only a name. */
  readonly canOpenSheets = input(true);

  readonly go = output<JournalSpot>();
  readonly openSheet = output<number>();
  readonly started = output<void>();

  readonly players = computed(() => playersOf(this.index()));
  readonly tonight = computed(() => {
    const index = this.index();
    const page = index && this.hasTonight() ? runningSession(index) : undefined;
    return page && { id: page.id, isNew: page.isNew, ...rowOfRunning(page.session!) };
  });
  readonly sections = computed(() => {
    const index = this.index();
    if (!index) return [];
    return JOURNAL_SECTIONS
      .map(section => ({ ...section, entries: entriesOf(index, section) }))
      .filter(({ entries }) => entries.length > 0)
      .map(section => ({ ...section, isNew: section.entries.some(({ page }) => page?.isNew) }));
  });

  readonly openPageId = computed(() => {
    const beside = this.beside();
    return beside?.kind === 'page' ? beside.pageId : null;
  });
  readonly openSheetId = computed(() => {
    const beside = this.beside();
    return beside?.kind === 'character' ? beside.sheetId : null;
  });
  private readonly sectionBeside = computed<JournalSectionId | null>(() => {
    const beside = this.beside();
    if (beside?.kind === 'section') return beside.section;
    if (beside?.kind === 'character') return 'characters';
    const index = this.index();
    const page = index && beside?.kind === 'page' && findPage(index, beside.pageId);
    return page && !page.session?.running ? sectionOfKind(page.kind) : null;
  });
  /** The section that shows its things. Another tap on it folds them away. */
  readonly openSection = linkedSignal(() => this.sectionBeside());

  isOpenBeside({ page, character }: JournalEntry): boolean {
    return page ? page.id === this.openPageId() : character?.sheetId === this.openSheetId();
  }

  onSection(section: JournalSectionId): void {
    const beside = this.beside();
    if (beside?.kind === 'section' && beside.section === section) {
      this.openSection.update(open => (open === section ? null : section));
    } else {
      this.go.emit({ kind: 'section', section });
    }
  }

  onEntry({ page, character }: JournalEntry): void {
    if (page) this.go.emit({ kind: 'page', pageId: page.id });
    else if (character) this.openSheet.emit(character.sheetId);
  }
}
