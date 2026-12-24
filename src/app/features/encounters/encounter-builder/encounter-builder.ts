import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, computed, inject, linkedSignal, signal, viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { Bestiary } from '../../../shared/components/bestiary/bestiary';
import { BestiaryPick } from '../../../shared/components/bestiary/bestiary.model';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { SaveProblem } from '../../../shared/components/save-problem/save-problem';
import { SavingSpinner } from '../../../shared/components/saving-spinner/saving-spinner';
import { EncounterService } from '../../../shared/services/encounter.service';
import { ScreenLayout } from '../../../shared/services/screen-layout.service';
import { ChangeKeeper, UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { ENCOUNTERS_LIST_PATH, encounterEditPath } from '../encounter-routes';
import { EnvironmentList } from './components/environment-list/environment-list';
import { FightPanel } from './components/fight-panel/fight-panel';
import { Pane, PaneSwitch } from './components/pane-switch/pane-switch';
import { EncounterDraft } from './encounter-draft';

/** The server's limit. */
const MAX_NAME_LENGTH = 200;

/** 'none' is a new encounter nobody has touched: there is nothing saved and nothing to lose. */
type SaveStatus = 'none' | 'saving' | 'saved' | 'unsaved' | 'failed';

/** A failed save has a line of its own, with a button. */
const SAVE_MESSAGES: Record<SaveStatus, string> = {
  none: '',
  saving: '',
  saved: 'Saved',
  unsaved: 'Unsaved changes',
  failed: '',
};

/**
 * Where a GM builds or changes an encounter: what there is to pick from on one side, and the fight with
 * its budget on the other. `EncounterDraft` holds the encounter; this loads and saves it.
 */
@Component({
  selector: 'app-encounter-builder',
  templateUrl: './encounter-builder.html',
  styleUrl: './encounter-builder.css',
  imports: [Bestiary, ConfirmDialog, EnvironmentList, FightPanel, PaneSwitch, RouterLink, SaveProblem, SavingSpinner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page-fill', '[class.page-bare]': 'isPhone()', '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class EncounterBuilder implements ChangeKeeper, OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly encounterService = inject(EncounterService);
  private readonly destroyRef = inject(DestroyRef);
  /** A phone gives the lists the height of the menu; the builder's own bar leads back. */
  protected readonly isPhone = inject(ScreenLayout).isPhone;

  private readonly environmentList = viewChild(EnvironmentList);
  private readonly saveButton = viewChild<ElementRef<HTMLElement>>('saveButton');

  readonly encountersListPath = ENCOUNTERS_LIST_PATH;
  readonly maxNameLength = MAX_NAME_LENGTH;

  readonly encounterId = signal<number | null>(null);
  readonly draft = new EncounterDraft();

  readonly loading = signal(false);
  readonly loadError = signal(false);
  readonly saving = signal(false);

  /** On a phone, the one pane that shows. */
  readonly pane = signal<Pane>('adversaries');
  /** The list beside the fight, where there is room for both. */
  readonly list = linkedSignal<Pane, Pane>({
    source: this.pane,
    computation: (pane, previous) => (pane === 'fight' ? previous?.value ?? 'adversaries' : pane),
  });
  readonly nextPick = signal<BestiaryPick | null>(null);
  readonly lastAdded = signal<BestiaryPick | null>(null);

  /** What was on screen when a save last failed, so the next edit takes the message down. */
  private readonly onScreenAtFailure = signal<string | null>(null);

  readonly hasUnsavedChanges = this.draft.hasUnsavedChanges;
  readonly saveStatus = computed<SaveStatus>(() => {
    if (this.saving()) return 'saving';
    if (!this.hasUnsavedChanges()) return this.encounterId() === null ? 'none' : 'saved';
    return this.onScreenAtFailure() === this.draft.text() ? 'failed' : 'unsaved';
  });
  readonly saveMessage = computed(() => SAVE_MESSAGES[this.saveStatus()]);

  /** Set while the leave question is on screen; answering it lets the navigation go or stops it. */
  readonly answerLeaving = signal<((leave: boolean) => void) | null>(null);

  constructor() {
    inject(UnsavedChanges).watch(this);
  }

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (idParam === null) return;

    this.encounterId.set(Number(idParam));
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.encounterService
      .getEncounter(this.encounterId()!, 'environment,adversaryDetails')
      .pipe(catchError(() => { this.loadError.set(true); return of(null); }))
      .subscribe(response => {
        this.loading.set(false);
        if (response) this.draft.load(response);
      });
  }

  onPicked(pick: BestiaryPick): void {
    this.draft.add(pick.adversary, pick.count);
    this.lastAdded.set({ ...pick });
  }

  showEnvironments(): void {
    this.pane.set('environments');
    // On a phone, the button that was pressed is now hidden.
    this.environmentList()?.focusSearch();
  }

  onNameInput(event: Event): void {
    this.draft.name.set((event.target as HTMLInputElement).value);
  }

  canLeave(): boolean | Promise<boolean> {
    if (!this.hasUnsavedChanges()) return true;
    return new Promise(resolve => this.answerLeaving.set(resolve));
  }

  isSaving(): boolean {
    return this.saving();
  }

  /** Empty once the form is left: the GM was asked then. */
  unsavedText(): string {
    return this.hasUnsavedChanges() && !this.destroyRef.destroyed ? `Encounter: ${this.draft.name().trim() || 'no name yet'}` : '';
  }

  onLeavingAnswered(leave: boolean): void {
    this.answerLeaving()?.(leave);
    this.answerLeaving.set(null);
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  onSave(): void {
    // There is nothing to save in a new encounter nobody has touched.
    if (this.saving() || this.saveStatus() === 'none') return;

    this.saving.set(true);
    this.onScreenAtFailure.set(null);

    const sent = this.draft.toSend();
    const { payload } = sent;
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
          this.onScreenAtFailure.set(this.draft.text());
          return;
        }
        this.encounterId.set(response.id);
        this.draft.markSaved(sent, response);
        this.onSaved(response.id);
      });
  }

  /** The button that was pressed goes away with the message. */
  retrySave(): void {
    this.saveButton()?.nativeElement.focus();
    this.onSave();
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
}
