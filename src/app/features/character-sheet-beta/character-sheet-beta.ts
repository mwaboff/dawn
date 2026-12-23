import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { DecimalPipe, LowerCasePipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { EMPTY, Observable, catchError, map, of, tap, timeout } from 'rxjs';
import { CharacterSheet, SendRequest, SheetValues } from '../character-sheet/character-sheet';
import { SavingSpinner } from '../../shared/components/saving-spinner/saving-spinner';
import { ResourceTracker } from '../../shared/components/resource-tracker/resource-tracker';
import { FormatTextPipe } from '../../shared/pipes/format-text.pipe';
import { EntityCard } from '../../shared/components/entity-card/entity-card';
import { EntityCardData } from '../../shared/components/entity-card/entity-card.model';
import { BeastformSectionBeta } from './components/beastform-section-beta/beastform-section-beta';
import { MartialStancePanelBeta } from './components/martial-stance-panel-beta/martial-stance-panel-beta';
import { TransformationPanelBeta } from './components/transformation-panel-beta/transformation-panel-beta';
import { CompanionPanelBeta } from './components/companion-panel-beta/companion-panel-beta';
import { InventoryEditEvent } from '../character-sheet/components/inventory-section/inventory-section';
import { ItemCreatedEvent, ItemFormModal } from '../character-sheet/components/item-form-modal/item-form-modal';
import { InventorySectionBeta } from './components/inventory-section-beta/inventory-section-beta';
import { ItemKind } from '../../shared/utils/item-routes.utils';
import { CharacterSheetResponse, UpdateCharacterSheetRequest } from '../create-character/models/character-sheet-api.model';
import { ModifierIndicator } from '../character-sheet/components/modifier-indicator/modifier-indicator';
import { RestrictedCardPlaceholder } from '../character-sheet/components/restricted-card-placeholder/restricted-card-placeholder';
import { PrayerDiceTracker } from '../character-sheet/components/prayer-dice-tracker/prayer-dice-tracker';
import { LockIcon } from '../../shared/components/lock-icon/lock-icon';
import { DiceRoller } from '../../shared/components/dice-roller/dice-roller';
import { CollapsibleCardGroup } from './components/collapsible-card-group/collapsible-card-group';
import { DiceRollerService } from '../../core/services/dice-roller.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { RollOptionsDirective, RollOption } from '../../shared/components/roll-options/roll-options.directive';
import { mapToCharacterSheetView } from '../character-sheet/utils/character-sheet-view.mapper';
import { buildTraitRollRequest } from '../character-sheet/utils/roll-request.utils';
import { CharacterSheetView, DomainCardSummary, TraitDisplay } from '../character-sheet/models/character-sheet-view.model';
import {
  ancestryCardToEntity,
  classCardToEntity,
  communityCardToEntity,
  domainCardToEntity,
  subclassCardToEntity,
} from './utils/entity-card.mapper';
import { orderClassGroupCards } from './utils/card-group-order.utils';
import { FeatureActions } from './components/feature-actions/feature-actions';
import { ChangeNotice } from './components/change-notice/change-notice';
import { PressQuestion } from './components/press-question/press-question';
import { WeaponRolls } from './components/weapon-rolls/weapon-rolls';
import { ActionPress, ActionSource, SheetUpdate, TrackChange } from './models/card-action.model';
import { hasControls } from './utils/actions/action-buttons.utils';
import { openQuestion, pressUpdate, rollRequest } from './utils/actions/action-press.utils';
import { takeBreak, vaultUpdate } from './utils/actions/action-breaks.utils';
import { shownValues, withEffectsPaused } from './utils/actions/action-state.utils';
import { cardBonuses, experienceStats } from './utils/actions/card-bonuses.utils';
import { hasOpenChoice, withOnlyChoices } from './utils/actions/one-time-choice.utils';
import { LastAmounts, sourceKey, toActionSheet, toActionSources } from './utils/actions/action-sheet.mapper';
import { trackChanges } from './utils/actions/action-text.utils';
import { ANSWER_TIMEOUT_MS, SaveQueue } from './utils/save-queue';
import { RestControl } from './components/rest/rest-control';
import { RestApplyResult, RestMoveAccess, RestOutcome } from './components/rest/models/rest.model';
import {
  restUpdateRequest,
  toRestCharacterState,
} from './components/rest/utils/rest-state.mapper';
import { SinglePress } from './directives/single-press.directive';
import { NewSession, NewSessionChoice, NewSessionDialog } from './components/new-session-dialog/new-session-dialog';

/** Pairs a mapped `EntityCardData` with the original numeric id `onVaultCard`/`onEquipCard`
 * (inherited from `CharacterSheet`) need -- `EntityCardData.id` is `string | number` and isn't
 * guaranteed to round-trip, so the raw id travels alongside rather than being parsed back out. */
interface DomainCardEntry {
  readonly cardId: number;
  readonly card: EntityCardData;
  /** The features that have something to press or count. */
  readonly controls: readonly ActionSource[];
  /** The card has several features, so its controls need their names. */
  readonly showNames: boolean;
}

/**
 * Beta rendering of {@link CharacterSheet}: same inherited data loading, save pipelines, equip
 * constraints and handlers, with a new template and stylesheet. Only this sheet has rests, buttons
 * on domain cards, and the bonuses those cards give.
 *
 * The six hand-inlined `expandable-card` blocks become four collapsible `EntityCard` grids -- class
 * and subclass share a group, as do ancestry and community; the four Hope & Fear panels swap for their beta siblings;
 * the inventory manager and the Equipped Armor panel stay classic, deferred to a later rework.
 * Equipped Weapons keeps its classic card markup too, except the damage and trait, which are
 * buttons that roll (see `WeaponRolls`) -- inventory/catalogue weapon rows are still deferred.
 */
@Component({
  selector: 'app-character-sheet-beta',
  templateUrl: './character-sheet-beta.html',
  styleUrls: [
    '../../shared/styles/sheet-header.css',
    './character-sheet-beta.css',
    './character-sheet-beta-traits.css',
    './character-sheet-beta-layout.css',
    './character-sheet-beta-cards.css',
    './character-sheet-beta-equipment.css',
    './character-sheet-beta-notes.css',
    './character-sheet-beta-rest.css',
    './character-sheet-beta-restricted.css',
    './character-sheet-beta-notice.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SavingSpinner,
    RouterLink,
    FormatTextPipe,
    InventorySectionBeta,
    ModifierIndicator,
    DiceRoller,
    DecimalPipe,
    LowerCasePipe,
    BeastformSectionBeta,
    MartialStancePanelBeta,
    TransformationPanelBeta,
    ResourceTracker,
    CompanionPanelBeta,
    ItemFormModal,
    EntityCard,
    CollapsibleCardGroup,
    RollOptionsDirective,
    FeatureActions,
    ChangeNotice,
    PressQuestion,
    RestControl,
    NewSessionDialog,
    SinglePress,
    RestrictedCardPlaceholder,
    LockIcon,
    PrayerDiceTracker,
    NgTemplateOutlet,
    WeaponRolls,
  ],
})
export class CharacterSheetBeta extends CharacterSheet {
  /**
   * A second reference to the same `providedIn: 'root'` singleton `CharacterSheet` already
   * injects -- that one is `private` on the base class, so it isn't reachable from here, and
   * roll handlers must live on `CharacterSheetBeta` only (never the base) or they would leak
   * into classic.
   */
  private readonly diceRoller = inject(DiceRollerService);

  /**
   * When off, cards show nothing to press or count. On the viewer's own sheet that also pauses the
   * effects they switched on. Someone else's sheet keeps its real numbers.
   */
  readonly showCardActions = inject(PreferencesService).showCardActions;

  /** Class cards then their subclass cards, one combined "Class & Subclass" group -- ordering
   * rules and the class-to-subclass linkage live in `orderClassGroupCards`. */
  readonly classGroupCardEntities = computed<EntityCardData[]>(() => {
    const sheet = this.characterSheet();
    return orderClassGroupCards(sheet?.classCards ?? [], sheet?.subclassCards ?? []).map(entry =>
      entry.kind === 'class' ? classCardToEntity(entry.card) : subclassCardToEntity(entry.card),
    );
  });
  /** Ancestry before community, one combined "Ancestry & Community" group. */
  readonly heritageCardEntities = computed<EntityCardData[]>(() => {
    const sheet = this.characterSheet();
    return [
      ...(sheet?.ancestryCards ?? []).map(ancestryCardToEntity),
      ...(sheet?.communityCards ?? []).map(communityCardToEntity),
    ];
  });
  readonly equippedDomainCardEntries = computed<DomainCardEntry[]>(() =>
    (this.characterSheet()?.equippedDomainCards ?? []).map(card =>
      this.toCardEntry(card, toActionSources(card, this.lastAmounts()))),
  );
  /** A vaulted card does nothing, except that a one-time choice can still be made or corrected. */
  readonly vaultDomainCardEntries = computed<DomainCardEntry[]>(() =>
    (this.characterSheet()?.vaultDomainCards ?? []).map(card =>
      this.toCardEntry(card, toActionSources(card).map(withOnlyChoices))),
  );
  /** The vault starts collapsed, so its heading says when a card in it is waiting for a choice. */
  readonly choiceInVault = computed(() =>
    this.vaultDomainCardEntries().some(({ controls }) => controls.some(hasOpenChoice)),
  );

  private toCardEntry(card: DomainCardSummary, sources: readonly ActionSource[]): DomainCardEntry {
    const sheet = this.actionSheet();
    return {
      cardId: card.id,
      card: domainCardToEntity(card),
      controls: sources.filter(source =>
        this.showCardActions() && sheet && hasControls(source, sheet, this.isOwner())),
      showNames: card.features.length > 1,
    };
  }

  private readonly cardBonuses = computed(() => {
    const raw = this.rawSheet();
    if (!raw) return [];
    const areEffectsPaused = !this.showCardActions() && this.isOwner();
    return cardBonuses(areEffectsPaused ? withEffectsPaused(raw) : raw);
  });
  readonly experiences = computed(() => experienceStats(this.characterSheet()?.experiences ?? [], this.cardBonuses()));

  protected override toView(raw: CharacterSheetResponse): CharacterSheetView {
    return mapToCharacterSheetView(raw, this.cardBonuses());
  }

  /**
   * What the item dialog is doing: building a new item of `kind`, or editing the existing `itemId`.
   * One signal rather than two so the template mounts the dialog once -- two `@if` blocks over the
   * same component is the duplicated-branch pattern `.agents/rules/component-design.md` rules out.
   */
  readonly itemModalRequest = signal<{ kind: ItemKind; itemId: number | null } | null>(null);

  protected override expandFields(): string[] {
    return [...super.expandFields(), 'actions', 'associatedDomain'];
  }

  override setCreatingItemKind(kind: ItemKind | null): void {
    this.itemModalRequest.set(kind ? { kind, itemId: null } : null);
  }

  /**
   * Homebrew is edited in place here, where `CharacterSheet` navigates to the routed builder.
   * Staying on the sheet is the point of the card's Edit button -- the warning the builder page
   * carries in prose (an edit applies everywhere the item is used) moves into the dialog with it.
   */
  override onEditInventoryItem(event: InventoryEditEvent): void {
    this.itemModalRequest.set({ kind: event.type, itemId: event.itemId });
  }

  onItemModalCreated(event: ItemCreatedEvent): void {
    this.itemModalRequest.set(null);
    this.onAddInventoryItem(event);
  }

  /**
   * Rolls a trait: a plain click (the default `'normal'`) rolls with no advantage state, and the
   * `appRollOptions` menu's `rollOptionSelected` output calls this again with the picked option.
   * Anyone viewing the sheet can trigger a roll -- rolling is read-only, so this is deliberately
   * not gated on `isOwner()`.
   */
  onRollTrait(trait: TraitDisplay, option: RollOption = 'normal'): void {
    const advantage = option === 'normal' ? undefined : option;
    this.diceRoller.externalTrigger(buildTraitRollRequest(trait, advantage));
  }

  /**
   * An edit changes the catalogue item, not the inventory entry pointing at it, so there is nothing
   * to send -- the sheet just has to re-read what it now says.
   */
  onItemModalUpdated(): void {
    this.itemModalRequest.set(null);
    const id = this.characterSheet()?.id;
    if (id !== undefined) this.loadCharacterSheet(id);
  }

  /** Null while the modal is closed or a rest is in flight; drives its summary-or-retry step. */
  readonly restApply = signal<RestApplyResult | null>(null);

  /**
   * True when a companion write from the rest just taken failed. Scoped to this rest by
   * `onRestSubmitted` clearing `companionError` before it saves anything.
   */
  readonly restCompanionSaveFailed = computed(() => this.companionError() !== null);

  /** The two gated downtime moves, reusing the predicates the header shields already run on. */
  readonly restAccess = computed<RestMoveAccess>(() => ({
    warlockResources: this.showWarlockResources(),
    martialStances: this.showMartialStances(),
  }));

  /**
   * What the rest starts from. Read from the optimistic computeds rather than the raw response, so a
   * pip toggled within the last 800ms counts.
   */
  private readonly liveValues = computed(() => ({
    view: this.characterSheet(),
    raw: this.rawSheet(),
    hitPointMarked: this.markedHp(),
    stressMarked: this.markedStress(),
    armorMarked: this.markedArmor(),
    hopeHeld: this.markedHope(),
    hopeCap: (this.characterSheet()?.hopeMax.modified ?? 0) + this.companionGrantedHopeSlots(),
  }));

  /** A rest and a new session change vaulted cards too, because uses and tokens stay on them. */
  private readonly cardSources = computed(() => {
    const sheet = this.characterSheet();
    return [...(sheet?.equippedDomainCards ?? []), ...(sheet?.vaultDomainCards ?? [])]
      .flatMap(card => toActionSources(card));
  });

  readonly restState = computed(() =>
    toRestCharacterState({
      ...this.liveValues(),
      focusHeld: this.markedFocus(),
      focusMax: this.focusMax(),
      favor: this.currentFavor(),
      companions: this.companions(),
      cards: this.cardSources(),
    }),
  );

  /** What the card buttons start from. */
  readonly actionSheet = computed(() => {
    const raw = this.rawSheet();
    const view = this.characterSheet();
    return raw && view ? toActionSheet(raw, view, this.cardBonuses()) : null;
  });

  /** A press that is waiting for an answer. Drives the dialog beside the cards. */
  readonly askedPress = signal<ActionPress | null>(null);
  private readonly lastAmounts = signal<LastAmounts>({});
  /** What the last press changed on the tracks at the top of the sheet. */
  readonly changes = signal<readonly TrackChange[]>([]);
  /** Non-null after what a card did couldn't be saved, or a save got no answer. */
  readonly saveNotice = signal<string | null>(null);

  private readonly saveQueue = new SaveQueue(() => this.recoverFromFailedSave());

  /** Asks what the press still needs, then carries it out. */
  onActionPress(press: ActionPress): void {
    const isReady = openQuestion(press) === null;
    this.askedPress.set(isReady ? null : press);
    if (isReady) this.carryOut(press);
  }

  private carryOut({ button, source, choice }: ActionPress): void {
    const sheet = this.actionSheet();
    if (!sheet) return;

    const request = rollRequest(button, source, sheet, choice);
    let rollTotal: number | undefined;
    if (request && button.needsRollTotal) rollTotal = this.diceRoller.rollInTray(request).total;
    else if (request) this.diceRoller.externalTrigger(request);

    const { amount } = choice;
    if (amount !== undefined) this.lastAmounts.update(all => ({ ...all, [sourceKey(source)]: amount }));
    this.onCardUpdate(pressUpdate(button, source, sheet, { ...choice, rollTotal }));
  }

  /** Shows and saves what a card changed. */
  onCardUpdate(update: SheetUpdate): void {
    const raw = this.rawSheet();
    const sheet = this.actionSheet();
    if (!raw || !sheet || !this.isOwner() || Object.keys(update).length === 0) return;

    this.saveNotice.set(null);
    const changes = trackChanges(sheet, update);
    if (changes.length > 0) this.changes.set(changes);
    this.save(shownValues(raw, update), update, request$ => this.saveQueue.addPress(request$))
      .pipe(catchError(() => EMPTY))
      .subscribe();
  }

  /** Moving a card to the vault also switches its effects off. */
  override onVaultCard(cardId: number): void {
    const card = this.characterSheet()?.equippedDomainCards.find(({ id }) => id === cardId);
    if (!card) return;
    this.onCardUpdate({ ...this.swappedCardIds(cardId, 'to-vault'), ...vaultUpdate(toActionSources(card)) });
  }

  override onEquipCard(cardId: number): void {
    this.onCardUpdate({ ...this.swappedCardIds(cardId, 'to-equipped') });
  }

  /** Every change takes its turn, because a card press builds on the values before it. */
  protected override save(
    values: SheetValues,
    request: UpdateCharacterSheetRequest = values,
    send: SendRequest = request$ => this.saveQueue.add(request$),
  ): Observable<unknown> {
    return super.save(values, request, send);
  }

  /** Says on the sheet that a change was lost. */
  private recoverFromFailedSave(): Observable<unknown> {
    return this.reloadAfterFailedSave().pipe(tap(notice => this.saveNotice.set(notice)));
  }

  /** Loads the saved sheet again. Returns what to say about it, for a caller that shows a message. */
  private reloadAfterFailedSave(): Observable<string> {
    this.askedPress.set(null);
    this.changes.set([]);
    return this.reloadSaved().pipe(
      timeout({ first: ANSWER_TIMEOUT_MS }),
      map(() => 'An earlier change may not have saved. Your sheet has been reloaded.'),
      catchError(() => of('An earlier change may not have saved. Check your connection, then try again.')),
    );
  }

  /**
   * For a rest and a new session. Their own dialog says when they fail, so a message on the sheet
   * always means that something else was lost.
   */
  private readonly sendBreak: SendRequest = request$ =>
    this.saveQueue.addPress(request$, () => this.reloadAfterFailedSave());

  /**
   * The rest's one write. `save` replaces any pip toggled in the last 800ms on a track the rest
   * moved, so the debounced save still due for it sends the post-rest value.
   */
  onRestSubmitted(outcome: RestOutcome): void {
    const raw = this.rawSheet();
    if (!raw || !this.isOwner() || this.hfActionInFlight()) return;

    // Cleared up front, not inside `saveRestCompanions`, so that whatever `restCompanionSaveFailed`
    // reports on the summary belongs to THIS rest -- including the rest that writes no companion at
    // all, which must not inherit the banner from an earlier companion edit that failed.
    this.companionError.set(null);

    // Nothing moved, so there is nothing to save -- go straight to an honest summary.
    if (outcome.unchanged) {
      this.restApply.set({ status: 'saved' });
      return;
    }

    // A rest that only cleared companion Stress has nothing left to send for the sheet itself.
    const request = { ...restUpdateRequest(outcome.changes, outcome.previous), ...outcome.cardUpdate };
    if (Object.keys(request).length === 0) {
      this.saveRestCompanions(outcome);
      this.restApply.set({ status: 'saved' });
      return;
    }

    this.hfActionInFlight.set(true);
    this.restApply.set(null);

    this.save(shownValues(raw, request), request, this.sendBreak).subscribe({
      next: () => {
        this.saveRestCompanions(outcome);
        this.hfActionInFlight.set(false);
        this.restApply.set({ status: 'saved' });
      },
      error: () => {
        this.hfActionInFlight.set(false);
        this.restApply.set({ status: 'error' });
      },
    });
  }

  /**
   * The rest's companion writes: one PUT per companion whose Stress moved, routed through
   * `onCompanionStressChanged` for its optimistic update, per-companion rollback and error banner.
   *
   * Fired only once the sheet write has been accepted, never before. A failed sheet write leaves
   * the modal on the moves step with its selections and Creature Comfort elections intact, and a
   * resubmit re-resolves the rest against the LIVE companion state -- so a companion cleared ahead
   * of a failure would be cleared a second time by the retry, spending one once-per-rest Creature
   * Comfort twice.
   *
   * A write that fails rolls its own companion back and raises `companionError`, which the rest's
   * summary reports through `restCompanionSaveFailed` -- the sheet's banner sits behind the open
   * modal, so on its own it would let the summary claim a clear that never persisted.
   */
  private saveRestCompanions(outcome: RestOutcome): void {
    for (const change of outcome.companionChanges) {
      this.onCompanionStressChanged({ companionId: change.id, stressMarked: change.stressMarked });
    }
  }

  /** Null while the "New session" dialog is closed. */
  readonly newSessionStatus = signal<NewSession['status'] | null>(null);

  /** Read out when the dialog closes, for a player who can't see the cards change. */
  readonly newSessionSaved = signal('');

  /**
   * What the dialog shows. It follows the sheet, so trying again after a failed save starts from the
   * sheet as it is then. Only while saving does it stay as it was, because the sheet already shows
   * the new values.
   */
  readonly newSession = linkedSignal<NewSession | null, NewSession | null>({
    source: () => {
      const status = this.newSessionStatus();
      const rollsPrayerDice = this.showPrayerDice() && (this.prayerDiceSpellcastTrait()?.value ?? 0) > 0;
      return status && {
        status,
        changes: takeBreak('session', this.cardSources()),
        prayerDice: rollsPrayerDice ? this.prayerDice() : null,
      };
    },
    computation: (now, before) =>
      now?.status === 'saving' && before?.value ? { ...before.value, status: now.status } : now,
  });

  startNewSession({ rollPrayerDice }: NewSessionChoice): void {
    const raw = this.rawSheet();
    const session = this.newSession();
    if (!raw || !session || !this.isOwner()) return;

    const update = session.changes.update;
    const dice = rollPrayerDice ? { prayerDice: this.rollNewPrayerDice() } : {};
    this.newSessionSaved.set('');
    this.newSessionStatus.set('saving');
    this.save(
      { ...shownValues(raw, update), ...dice },
      { ...update, ...dice },
      this.sendBreak,
    ).subscribe({
      next: () => {
        this.newSessionStatus.set(null);
        this.newSessionSaved.set('Sheet updated.');
      },
      error: () => {
        // The Prayer Dice panel would go on describing a roll that is no longer on the sheet.
        this.lastPrayerDiceRoll.set(null);
        this.newSessionStatus.set('failed');
      },
    });
  }
}
