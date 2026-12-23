import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { AdversaryBrowser } from './components/adversary-browser/adversary-browser';
import { AdjustmentChange, BattlePointMeter } from './components/battle-point-meter/battle-point-meter';
import { CollapsibleSection } from './components/collapsible-section/collapsible-section';
import { EncounterRoster, LabelChangeEvent, RetierEvent } from './components/encounter-roster/encounter-roster';
import { EnvironmentPicker } from './components/environment-picker/environment-picker';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { SavingSpinner } from '../../../shared/components/saving-spinner/saving-spinner';
import { EncounterService } from '../../../shared/services/encounter.service';
import { AdversaryData } from '../../../shared/components/adversary-card/adversary-card.model';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { EncounterResponse } from '../../../shared/models/encounter-api.model';
import { BattlePointAdjustments } from '../../../shared/utils/battle-points.utils';
import { EncounterRosterInstance } from './models/encounter-roster-instance.model';
import { ENCOUNTERS_LIST_PATH, encounterEditPath } from '../encounter-routes';
import {
  buildEncounterPayload,
  fromApiAdjustments,
  mapResponseToEnvironmentCard,
  mapResponseToRosterInstances,
} from './encounter-builder.mapper';

let nextLocalId = 0;
function generateLocalId(): string {
  return `new-${Date.now()}-${nextLocalId++}`;
}

const DEFAULT_PARTY_SIZE = 4;

/** 'none' is a new encounter nobody has touched: there is nothing saved and nothing to lose. */
type SaveStatus = 'none' | 'saving' | 'saved' | 'unsaved' | 'failed';

const SAVE_MESSAGES: Record<SaveStatus, string> = {
  none: '',
  saving: '',
  saved: 'Saved',
  unsaved: 'Unsaved changes',
  failed: "Couldn't save. Your changes are still here.",
};

/** Sections a GM can minimize. Battle Points is deliberately excluded -- it's the builder's
 * centrepiece and always stays visible. */
type BuilderSection = 'roster' | 'environment' | 'adversaries';

interface SectionCollapseState {
  isCollapsed(section: BuilderSection): boolean;
  toggle(section: BuilderSection): void;
  expand(section: BuilderSection): void;
}

/**
 * Which of the three minimizable sections are collapsed. A plain factory (like
 * `panel-layout.store.ts`'s, scaled down) rather than a class field group, so this one cohesive
 * piece of view state -- and its three template call sites -- stay out of the component's own
 * concern count. No persistence: unlike the GM screen's multi-panel dashboard, this builder is a
 * single linear form filled out once per visit, not a layout preference worth remembering.
 */
function createSectionCollapse(): SectionCollapseState {
  // Environment starts collapsed -- it's a one-off scene stat block, not something every
  // encounter needs. This does NOT defer EnvironmentPicker's fetch: it's content projected into
  // CollapsibleSection's <ng-content>, and Angular creates projected component instances (firing
  // their ngOnInit) as part of *this* component's own view construction, before
  // CollapsibleSection's internal `@if` around <ng-content> is even evaluated. So the fetch still
  // fires on load regardless of collapse state (see encounter-builder.spec.ts's
  // "still fetches environments on load even though the section starts collapsed"). Collapsing
  // this section is purely a decluttering choice, not a load-deferral one.
  const collapsed = signal<ReadonlySet<BuilderSection>>(new Set(['environment']));
  return {
    isCollapsed: section => collapsed().has(section),
    toggle: section => {
      const next = new Set(collapsed());
      if (!next.delete(section)) next.add(section);
      collapsed.set(next);
    },
    expand: section => {
      if (!collapsed().has(section)) return;
      const next = new Set(collapsed());
      next.delete(section);
      collapsed.set(next);
    },
  };
}

/** How long the newly-added roster card keeps its highlight, and the SR announcement its text. */
const ADD_FEEDBACK_MS = 1200;

/**
 * Create/edit shell for a saved encounter. Owns every field the API stores and hands instant
 * Battle Point feedback to `BattlePointMeter` via the roster it holds.
 */
@Component({
  selector: 'app-encounter-builder',
  templateUrl: './encounter-builder.html',
  styleUrl: './encounter-builder.css',
  imports: [
    RouterLink,
    AdversaryBrowser,
    BattlePointMeter,
    CollapsibleSection,
    ConfirmDialog,
    EncounterRoster,
    EnvironmentPicker,
    SavingSpinner,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class EncounterBuilder implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly encounterService = inject(EncounterService);
  private readonly destroyRef = inject(DestroyRef);

  readonly encountersListPath = ENCOUNTERS_LIST_PATH;

  readonly encounterId = signal<number | null>(null);
  readonly name = signal('');
  readonly description = signal('');
  readonly partySize = signal(DEFAULT_PARTY_SIZE);
  readonly adjustments = signal<BattlePointAdjustments>({});
  readonly environmentId = signal<number | undefined>(undefined);
  /** The environment's display data (name/type/tier), kept alongside `environmentId` purely so
   * the roster can show what's attached without re-fetching -- see `onEnvironmentSelected` and
   * `mapResponseToEnvironmentCard`. Environments cost no Battle Points, so this never touches
   * `roster` or the meter. */
  readonly selectedEnvironment = signal<CardData | undefined>(undefined);
  readonly roster = signal<EncounterRosterInstance[]>([]);

  readonly loading = signal(false);
  readonly loadError = signal(false);
  readonly saving = signal(false);

  private readonly payload = computed(() =>
    buildEncounterPayload({
      name: this.name(),
      description: this.description(),
      partySize: this.partySize(),
      adjustments: this.adjustments(),
      environmentId: this.environmentId(),
      roster: this.roster(),
    }),
  );
  /** What Save would send for what is on screen, as text so two versions can be compared. */
  private readonly onScreen = computed(() => JSON.stringify(this.payload()));
  /** What the server is known to hold. A new encounter starts from the blank form. */
  private readonly onServer = signal(this.onScreen());
  /** What was on screen when a save last failed, so the next edit takes the message down. */
  private readonly onScreenAtFailure = signal<string | null>(null);

  readonly hasUnsavedChanges = computed(() => this.onScreen() !== this.onServer());
  readonly saveStatus = computed<SaveStatus>(() => {
    if (this.saving()) return 'saving';
    if (!this.hasUnsavedChanges()) return this.encounterId() === null ? 'none' : 'saved';
    return this.onScreenAtFailure() === this.onScreen() ? 'failed' : 'unsaved';
  });
  readonly saveMessage = computed(() => SAVE_MESSAGES[this.saveStatus()]);

  /** Set while the leave question is on screen; answering it lets the navigation go or stops it. */
  readonly answerLeaving = signal<((leave: boolean) => void) | null>(null);

  readonly sections = createSectionCollapse();

  /** Id of the roster instance to highlight, and the text an aria-live region announces, right
   * after `onAddAdversary` -- see ADD_FEEDBACK_MS. */
  readonly justAddedInstanceId = signal<string | null>(null);
  readonly addAnnouncement = signal('');
  private addFeedbackTimeout?: ReturnType<typeof setTimeout>;
  private announceTimeout?: ReturnType<typeof setTimeout>;

  constructor() {
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.addFeedbackTimeout);
      clearTimeout(this.announceTimeout);
    });
  }

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (idParam === null) return;

    const id = Number(idParam);
    this.encounterId.set(id);
    this.loading.set(true);
    this.encounterService
      .getEncounter(id, 'environment,adversaryDetails')
      .pipe(catchError(() => { this.loadError.set(true); return of(null); }))
      .subscribe(response => {
        this.loading.set(false);
        if (response) {
          this.applyEncounter(response);
        }
      });
  }

  onAddAdversary(adversary: AdversaryData): void {
    const localId = generateLocalId();
    this.roster.update(list => [
      ...list,
      { localId, adversaryId: adversary.id, adversary, displayOrder: list.length },
    ]);

    // Reveal where it landed even if the GM had minimized the roster while browsing.
    this.sections.expand('roster');

    clearTimeout(this.addFeedbackTimeout);
    this.justAddedInstanceId.set(localId);
    this.addFeedbackTimeout = setTimeout(() => this.justAddedInstanceId.set(null), ADD_FEEDBACK_MS);

    // Clear first so a second addition of the same-named adversary still changes the live
    // region's text content and gets re-announced, not silently swallowed as a no-op update.
    this.addAnnouncement.set('');
    clearTimeout(this.announceTimeout);
    this.announceTimeout = setTimeout(() => this.addAnnouncement.set(`${adversary.name} added to roster`), 50);
  }

  onRemoveInstance(localId: string): void {
    this.roster.update(list =>
      list.filter(i => i.localId !== localId).map((i, index) => ({ ...i, displayOrder: index })),
    );
  }

  onRetierInstance({ localId, tier }: RetierEvent): void {
    this.roster.update(list => list.map(i => (i.localId === localId ? { ...i, tierOverride: tier } : i)));
  }

  onLabelChange({ localId, label }: LabelChangeEvent): void {
    this.roster.update(list => list.map(i => (i.localId === localId ? { ...i, label: label || undefined } : i)));
  }

  onPartySizeChange(size: number): void {
    this.partySize.set(size);
  }

  onAdjustmentChange({ key, on }: AdjustmentChange): void {
    this.adjustments.update(adjustments => ({ ...adjustments, [key]: on }));
  }

  onEnvironmentSelected(card: CardData | undefined): void {
    this.environmentId.set(card?.id);
    this.selectedEnvironment.set(card);
  }

  onNameInput(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  onDescriptionInput(event: Event): void {
    this.description.set((event.target as HTMLTextAreaElement).value);
  }

  canLeave(): boolean | Promise<boolean> {
    if (!this.hasUnsavedChanges()) return true;
    return new Promise(resolve => this.answerLeaving.set(resolve));
  }

  onLeavingAnswered(leave: boolean): void {
    this.answerLeaving()?.(leave);
    this.answerLeaving.set(null);
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  onSave(): void {
    // The disabled button is not enough: two clicks can land before it redraws.
    if (this.saving() || !this.name().trim()) return;

    this.saving.set(true);
    this.onScreenAtFailure.set(null);

    const payload = this.payload();
    const sent = this.onScreen();
    const id = this.encounterId();
    const request$ = id === null
      ? this.encounterService.createEncounter(payload)
      // The server reads a missing environment as "leave it alone", so removing one is said outright.
      : this.encounterService.updateEncounter(id, { ...payload, clearEnvironment: payload.environmentId === undefined });

    // The response is not copied back into the form: the GM may have typed more since sending. Nor is
    // the request cancelled on leaving, so a save the GM asked for still arrives.
    request$
      .pipe(catchError(() => of(null)))
      .subscribe(response => {
        this.saving.set(false);
        if (!response) {
          this.onScreenAtFailure.set(this.onScreen());
          return;
        }
        this.encounterId.set(response.id);
        this.onServer.set(sent);
        this.onSaved(response.id);
      });
  }

  /**
   * A new encounter takes its edit address once nothing is waiting to be saved, so the move asks
   * nothing. The form stays as it is: see `EncounterBuilderPage`.
   */
  private onSaved(id: number): void {
    if (this.destroyRef.destroyed || this.hasUnsavedChanges()) return;

    if (this.answerLeaving()) {
      // Nothing is left to lose, so go where the GM was heading.
      this.onLeavingAnswered(true);
    } else if (!this.route.snapshot.paramMap.has('id')) {
      this.router.navigate([encounterEditPath(id)], { replaceUrl: true });
    }
  }

  private applyEncounter(response: EncounterResponse): void {
    this.encounterId.set(response.id);
    this.name.set(response.name);
    this.description.set(response.description ?? '');
    this.partySize.set(response.partySize ?? DEFAULT_PARTY_SIZE);
    this.adjustments.set(fromApiAdjustments(response));
    this.environmentId.set(response.environmentId);
    this.selectedEnvironment.set(mapResponseToEnvironmentCard(response));
    this.roster.set(mapResponseToRosterInstances(response));
    this.onServer.set(this.onScreen());
  }
}
