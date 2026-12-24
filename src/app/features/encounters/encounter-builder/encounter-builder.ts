import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, effect, inject, linkedSignal, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { Bestiary } from '../../../shared/components/bestiary/bestiary';
import { BestiaryPick } from '../../../shared/components/bestiary/bestiary.model';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { SaveProblem } from '../../../shared/components/save-problem/save-problem';
import { SavingSpinner } from '../../../shared/components/saving-spinner/saving-spinner';
import { EncounterService } from '../../../shared/services/encounter.service';
import { EscapeStack } from '../../../shared/services/escape-stack.service';
import { ScreenLayout } from '../../../shared/services/screen-layout.service';
import { ChangeKeeper, UnsavedChanges } from '../../../shared/services/unsaved-changes.service';
import { onPageReturn } from '../../../shared/utils/page-return.utils';
import { ENCOUNTERS_LIST_PATH, encounterEditPath } from '../encounter-routes';
import { BudgetBar } from './components/budget-bar/budget-bar';
import { CampaignLine } from './components/campaign-line/campaign-line';
import { EnvironmentList } from './components/environment-list/environment-list';
import { FightPanel } from './components/fight-panel/fight-panel';
import { Pane, PaneSwitch } from './components/pane-switch/pane-switch';
import { StartFight } from './components/start-fight/start-fight';
import { BUILDER_EXPAND } from './encounter-builder.mapper';
import { EncounterCampaigns } from './encounter-campaigns.service';
import { EncounterDraft } from './encounter-draft';
import { EncounterSave } from './encounter-save';

/** The server's limit. */
const MAX_NAME_LENGTH = 200;

/**
 * Where a GM builds or changes an encounter: what there is to pick from on one side, and the fight with
 * its budget on the other. `EncounterDraft` holds the encounter, this loads it, and `EncounterSave` saves it.
 */
@Component({
  selector: 'app-encounter-builder',
  templateUrl: './encounter-builder.html',
  styleUrl: './encounter-builder.css',
  imports: [
    Bestiary, BudgetBar, CampaignLine, ConfirmDialog, EnvironmentList, FightPanel, PaneSwitch, RouterLink, SaveProblem,
    SavingSpinner, StartFight,
  ],
  providers: [EncounterCampaigns],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'page-fill',
    '[class.page-bare]': 'isPhone()',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class EncounterBuilder implements ChangeKeeper, OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly encounterService = inject(EncounterService);
  private readonly destroyRef = inject(DestroyRef);
  /** A phone gives the lists the height of the menu; the builder's own bar leads back. */
  protected readonly isPhone = inject(ScreenLayout).isPhone;
  private readonly campaigns = inject(EncounterCampaigns);

  private readonly fightPanel = viewChild(FightPanel);
  private readonly budgetBar = viewChild(BudgetBar, { read: ElementRef });
  private readonly environmentList = viewChild(EnvironmentList);
  private readonly saveButton = viewChild<ElementRef<HTMLElement>>('saveButton');

  readonly encountersListPath = ENCOUNTERS_LIST_PATH;
  readonly maxNameLength = MAX_NAME_LENGTH;

  readonly draft = new EncounterDraft();
  readonly saves = new EncounterSave(this.draft, this.encounterService, () => this.meetLoadedParty());
  readonly encounterId = this.saves.encounterId;
  readonly saving = this.saves.saving;
  readonly saveStatus = this.saves.status;
  readonly saveMessage = this.saves.message;
  readonly saveFailureMessage = this.saves.failureMessage;

  readonly loading = signal(false);
  readonly loadError = signal(false);

  /** On a phone, the one pane that shows. */
  readonly pane = signal<Pane>('adversaries');
  /** The list beside the fight, where there is room for both. */
  readonly list = linkedSignal<Pane, Pane>({
    source: this.pane,
    computation: (pane, previous) => (pane === 'fight' ? previous?.value ?? 'adversaries' : pane),
  });
  readonly nextPick = signal<BestiaryPick | null>(null);
  readonly lastAdded = signal<BestiaryPick | null>(null);

  readonly hasUnsavedChanges = this.draft.hasUnsavedChanges;

  /** Set while the leave question is on screen; answering it lets the navigation go or stops it. */
  readonly answerLeaving = signal<((leave: boolean) => void) | null>(null);

  constructor() {
    // The sheet that a phone lays over the lists.
    const escapeStack = inject(EscapeStack);
    effect(onCleanup => {
      if (this.pane() === 'fight') onCleanup(escapeStack.add(() => this.closeFight(), () => this.budgetBar()?.nativeElement.offsetParent !== null));
    });
    inject(UnsavedChanges).watch(this);
    // The encounter may have been saved elsewhere meanwhile.
    onPageReturn(() => this.checkForNewer());
  }

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (idParam === null) {
      // "New encounter" on a campaign's GM screen or page names the campaign in the address.
      const campaignId = Number(this.route.snapshot.queryParamMap.get('campaign'));
      if (campaignId) this.draft.startIn(campaignId);
      this.loadCampaigns();
      return;
    }

    this.encounterId.set(Number(idParam));
    this.load();
  }

  loadCampaigns(): void {
    this.campaigns.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(list => {
      // An address can name a campaign that is not this GM's.
      if (list && this.encounterId() === null && !this.campaigns.find(this.draft.campaignId())) this.draft.startIn(undefined);
      this.draft.meetParty(this.campaigns.party(this.draft.campaignId()));
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.encounterService
      .getEncounter(this.encounterId()!, BUILDER_EXPAND)
      .pipe(catchError(() => { this.loadError.set(true); return of(null); }))
      .subscribe(response => {
        this.loading.set(false);
        if (!response) return;
        this.draft.load(response);
        this.loadCampaigns();
      });
  }

  private checkForNewer(): void {
    if (!this.loading() && !this.loadError()) this.saves.check();
  }

  private meetLoadedParty(): void {
    // A save that was on its way can end after the GM has left.
    if (!this.destroyRef.destroyed) this.loadCampaigns();
  }

  chooseVersion(version: 'newer' | 'this'): void {
    // The button that was pressed goes away with the message.
    this.saveButton()?.nativeElement.focus();
    this.saves.choose(version);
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

  /** On a phone: "This fight" over the list, and back. */
  toggleFight(): void {
    if (this.pane() === 'fight') {
      this.pane.set(this.list());
      return;
    }
    this.pane.set('fight');
    this.fightPanel()?.focusTitle();
  }

  private closeFight(): void {
    this.toggleFight();
    this.budgetBar()?.nativeElement.querySelector('button').focus();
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

    // Not cancelled on leaving, so a save the GM asked for still arrives.
    this.saves.send().subscribe(response => {
      if (response) this.onSaved(response.id);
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
  onSaved(id: number): void {
    if (this.destroyRef.destroyed || this.hasUnsavedChanges()) return;

    if (this.answerLeaving()) {
      // Nothing is left to lose, so go where the GM was heading.
      this.onLeavingAnswered(true);
    } else if (!this.route.snapshot.paramMap.has('id')) {
      this.router.navigate([encounterEditPath(id)], { replaceUrl: true });
    }
  }
}
