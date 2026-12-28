import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, inject, signal, computed, effect } from '@angular/core';
import { DecimalPipe, LowerCasePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, Subject, EMPTY, catchError, concatMap, debounce, filter, finalize, race, tap, throwError, timeout, timer } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CharacterSheetService } from '../../core/services/character-sheet.service';
import { AuthService } from '../../core/services/auth.service';
import { DiceRollerService } from '../../core/services/dice-roller.service';
import { DiceType } from '../../shared/models/dice-roller.model';
import { rollFocusRefresh } from './utils/focus-refresh.utils';
import { JournalLink } from '../../shared/components/journal/journal-link/journal-link';
import { SavingSpinner } from '../../shared/components/saving-spinner/saving-spinner';
import { ResourceTracker } from '../../shared/components/resource-tracker/resource-tracker';
import { FormatTextPipe } from '../../shared/pipes/format-text.pipe';
import { mapToCharacterSheetView } from './utils/character-sheet-view.mapper';
import { hasBeastformFeature } from './utils/beastform-access.utils';
import { hasMartialStances } from './utils/martial-stance-access.utils';
import { hasWarlockResources, hasBrawlerResources } from './utils/hf-class-resource-access.utils';
import { patronDieForLevel } from './utils/patron-die.utils';
import { hasCompanionFeature, showCompanionPanel, canCreateCompanion, companionClassFeatureReminders } from './utils/companion-access.utils';
import { BeastformSection } from './components/beastform-section/beastform-section';
import { MartialStancePanel } from './components/martial-stance-panel/martial-stance-panel';
import { TransformationPanel } from './components/transformation-panel/transformation-panel';
import { CompanionPanel, CompanionStressChangedEvent } from './components/companion-panel/companion-panel';
import { CompanionCreateSubmission, CompanionUpdateSubmission } from './components/companion-panel/components/companion-form-modal/companion-form-modal';
import { UnsavedEdits } from './components/unsaved-edits/unsaved-edits';
import { HoldsChanges } from '../../core/guards/unsaved-changes.guard';
import { ANSWER_TIMEOUT_MS } from '../../shared/utils/save-queue';
import { keepScrollPlace } from '../../shared/utils/scroll-place.utils';
import { ChangeKeeper, UnsavedChanges } from '../../shared/services/unsaved-changes.service';
import { CompanionService } from '../../shared/services/companion.service';
import { CompanionApiResponse } from '../../shared/models/companion-api.model';
import { Experience, isExperienceComplete } from '../../shared/models/experience.model';
import { CharacterSheetView, TRAIT_SUBSKILLS, WeaponDisplay } from './models/character-sheet-view.model';
import { CharacterSheetResponse } from '../create-character/models/character-sheet-api.model';
import { InventorySection } from './components/inventory-section/inventory-section';
import { ItemFormModal, ItemCreatedEvent } from './components/item-form-modal/item-form-modal';
import { ItemKind, itemEditPath } from '../../shared/utils/item-routes.utils';
import { ModifierIndicator } from './components/modifier-indicator/modifier-indicator';
import { DiceRoller } from '../../shared/components/dice-roller/dice-roller';
import { RestrictedCardPlaceholder } from './components/restricted-card-placeholder/restricted-card-placeholder';
import { restrictedCardMessage } from '../../shared/components/daggerheart-card/daggerheart-card.model';
import { LockIcon } from '../../shared/components/lock-icon/lock-icon';
import { WeaponResponse } from '../../shared/models/weapon-api.model';
import { ArmorResponse } from '../../shared/models/armor-api.model';
import { LootApiResponse } from '../../shared/models/loot-api.model';
import { TransformationCardService } from '../../shared/services/transformation-card.service';
import { TransformationCardResponse } from '../../shared/models/transformation-card-api.model';
import {
  WeaponResponse as CsWeaponResponse,
  ArmorResponse as CsArmorResponse,
  InventoryWeaponResponse,
  InventoryArmorResponse,
  InventoryLootResponse,
  PrayerDie,
  UpdateCharacterSheetRequest,
} from '../create-character/models/character-sheet-api.model';
import { hasDevout, hasPrayerDice } from './utils/prayer-dice-access.utils';
import { SpellcastTrait, resolveSpellcastTrait } from './utils/spellcast-trait.utils';
import { rollPrayerDice, togglePrayerDieSpent } from './utils/prayer-dice.utils';
import {
  PrayerDiceRollSummary,
  PrayerDiceTracker,
} from './components/prayer-dice-tracker/prayer-dice-tracker';
import {
  InventoryRemoveEvent,
  InventoryEquipWeaponEvent,
  InventoryEquipArmorEvent,
  InventoryEditEvent,
} from './components/inventory-section/inventory-section';

type SheetField = keyof CharacterSheetResponse;
export type SheetValues = Partial<CharacterSheetResponse>;
/** Decides when a request goes out. */
export type SendRequest = (request$: Observable<CharacterSheetResponse>) => Observable<CharacterSheetResponse>;
type InventoryValues = Pick<SheetValues, 'inventoryWeapons' | 'inventoryArmors' | 'inventoryItems'>;

/** Fields edited in quick succession that share one delayed save and one saving indicator. */
const SECTION_FIELDS = {
  health: ['hitPointMarked', 'armorMarked'],
  hopeStress: ['hopeMarked', 'stressMarked'],
  gold: ['gold'],
  focus: ['focusMarked'],
  favor: ['favor'],
  prayerDice: ['prayerDice'],
  notes: ['notes'],
} satisfies Record<string, SheetField[]>;
type SaveSection = keyof typeof SECTION_FIELDS;

/** What a player calls the values. */
const FIELD_LABELS: Partial<Record<SheetField, string>> = {
  hitPointMarked: 'HP',
  armorMarked: 'Armor',
  hopeMarked: 'Hope',
  stressMarked: 'Stress',
  gold: 'Gold',
  focusMarked: 'Focus',
  favor: 'Favor',
  prayerDice: 'Prayer Dice',
  notes: 'Notes',
  activeMartialStanceId: 'Stance',
  activeMartialStance: 'Stance',
  transformationCardId: 'Transformation',
  transformationCard: 'Transformation',
  transformationTokens: 'Transformation tokens',
  wolfFormActive: 'Wolf form',
  equippedDomainCardIds: 'Cards',
  vaultDomainCardIds: 'Cards',
};

function fieldNames(fields: readonly SheetField[]): string {
  return [...new Set(fields.map(field => FIELD_LABELS[field] ?? 'Other changes'))].join(', ');
}

/** Lets a save without an answer fail, so that it doesn't hold up what comes after it. */
function answeredInTime<T>(request$: Observable<T>): Observable<T> {
  return request$.pipe(timeout({ first: ANSWER_TIMEOUT_MS, with: () => throwError(() => new Error('No answer')) }));
}

function pickFields(values: SheetValues, keep: (field: SheetField) => boolean): SheetValues {
  return Object.fromEntries(Object.entries(values).filter(([field]) => keep(field as SheetField)));
}

@Component({
  selector: 'app-character-sheet',
  templateUrl: './character-sheet.html',
  styleUrls: ['./character-sheet.css', './character-sheet-layout.css', './character-sheet-panels.css', './character-sheet-equipment.css', './character-sheet-notes.css', './character-sheet-restricted.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [JournalLink, SavingSpinner, RouterLink, FormatTextPipe, InventorySection, ModifierIndicator, DiceRoller, DecimalPipe, LowerCasePipe, BeastformSection, MartialStancePanel, TransformationPanel, ResourceTracker, CompanionPanel, ItemFormModal, RestrictedCardPlaceholder, LockIcon, PrayerDiceTracker, UnsavedEdits],
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
    // A phone can close a page it has hidden without another word.
    '(document:visibilitychange)': 'saveTyped()',
  },
})
export class CharacterSheet implements ChangeKeeper, HoldsChanges, OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly characterSheetService = inject(CharacterSheetService);
  private readonly authService = inject(AuthService);
  private readonly diceRollerService = inject(DiceRollerService);
  private readonly transformationCardService = inject(TransformationCardService);
  private readonly companionService = inject(CompanionService);

  readonly loading = signal(true);
  readonly error = signal(false);
  /** Always derived from `rawSheet`, so it can't show an older value than the rest of the page. */
  readonly characterSheet = computed<CharacterSheetView | null>(() => {
    const raw = this.rawSheet();
    return raw ? this.toView(raw) : null;
  });
  /** Set when the sheet went back to its saved values, or may be behind them. */
  readonly saveNotice = signal<string | null>(null);
  readonly inventoryError = signal<string | null>(null);
  /** Non-null while the create-item modal is open; the kind it is locked to. */
  readonly creatingItemKind = signal<ItemKind | null>(null);
  /** The sheet as the server last confirmed it. */
  private readonly savedSheet = signal<CharacterSheetResponse | null>(null);
  /** Values on screen that the server hasn't confirmed. When saving fails, an edit stays here. Every
   * other change is dropped, so what shows again is the saved value. */
  private readonly unsavedValues = signal<SheetValues>({});
  /** The sheet as shown. Change it through `edit` or `save`. `protected` so
   * `CharacterSheetBeta` can read it for a beta-only action, the same reason `loadCharacterSheet`
   * and `save` are protected. Classic never reaches for it from outside this class. */
  protected readonly rawSheet = computed<CharacterSheetResponse | null>(() => {
    const saved = this.savedSheet();
    return saved && { ...saved, ...this.unsavedValues() };
  });
  private readonly expandedCardIds = signal<Set<number>>(new Set());
  private nextTempInventoryId = -1;

  private readonly swapInFlight = signal(false);
  /** True while a Hope & Fear stance/transformation PUT is in flight; disables the panel controls. */
  readonly hfActionInFlight = signal(false);

  readonly lastFocusRoll = signal<number | null>(null);

  readonly lastPrayerDiceRoll = signal<PrayerDiceRollSummary | null>(null);
  /**
   * Whether to apply Devout's extra die. Defaults on because rolling one more d4 and dropping the
   * lowest can only improve the dice kept -- there is no reading where a Seraph wants the worse
   * set. Deliberately not persisted: the toggle only has an effect at the instant of a roll, and
   * Prayer Dice are rolled once a session.
   */
  readonly useDevout = signal(true);

  private readonly destroyRef = inject(DestroyRef);

  private readonly edited$ = new Subject<SheetValues>();
  private readonly pauseEnded$ = new Subject<void>();
  /** Edits whose delayed save hasn't been sent, or has failed. Kept apart from the values shown, which can also
   * include the cost of an action the server may still reject. */
  private waitingEdits: SheetValues = {};
  /** What the player is told about, from the moment a save fails until it works or they try again. */
  private readonly failedFields = signal<readonly SheetField[]>([]);
  readonly failedText = computed(() => fieldNames(this.failedFields()));
  /** Set while the player is asked whether to leave without those edits. */
  readonly answerLeaving = signal<((leave: boolean) => void) | null>(null);
  /** Taken off the sheet when their save failed, and not saved since. */
  private lostValues: SheetValues = {};
  private lastSaveNumber = 0;
  /** The newest save of each field that the server accepted. */
  private readonly acceptedSaves = new Map<SheetField, number>();

  private readonly savingSections = signal<ReadonlySet<SaveSection>>(new Set());
  readonly isSavingHealth = computed(() => this.savingSections().has('health'));
  readonly isSavingHopeStress = computed(() => this.savingSections().has('hopeStress'));
  readonly isSavingGold = computed(() => this.savingSections().has('gold'));
  readonly isSavingFocus = computed(() => this.savingSections().has('focus'));
  readonly isSavingFavor = computed(() => this.savingSections().has('favor'));
  readonly isSavingPrayerDice = computed(() => this.savingSections().has('prayerDice'));

  readonly markedHp = computed(() => this.rawSheet()?.hitPointMarked ?? 0);
  readonly markedStress = computed(() => this.rawSheet()?.stressMarked ?? 0);
  /** Clamped against `hopeMax + companionGrantedHopeSlots`, not just `hopeMax` -- if a companion
   * carrying `LIGHT_IN_THE_DARK` is deleted (or that Training is removed) while a bonus slot was
   * marked, the derived total shrinks and a stale `hopeMarked` must not exceed it. Do not route
   * this through the `HOPE_MAX` modifier system -- see companions plan §6.4. */
  readonly markedHope = computed(() => {
    const total = (this.characterSheet()?.hopeMax.modified ?? 0) + this.companionGrantedHopeSlots();
    return Math.min(this.rawSheet()?.hopeMarked ?? 0, total);
  });
  readonly markedArmor = computed(() => this.rawSheet()?.armorMarked ?? 0);
  readonly currentGold = computed(() => this.rawSheet()?.gold ?? 0);

  /**
   * Armor score, Major Damage Threshold and Severe Damage Threshold are all derived from the
   * equipped armor's own base numbers (`mapToCharacterSheetView`). When that armor is restricted,
   * those base numbers are redacted, so the mapper falls back to 0 purely to keep the Armor pip
   * tracker's `max` computable -- showing that 0 as the visible stat itself would present a
   * fabricated fact as real, exactly what this redaction scheme exists to prevent.
   * `CharacterSheetView.armorRestricted` (computed once by the mapper, not re-derived here from
   * `activeArmor?.restricted`) is the one signal the header needs to swap each of those three
   * badges for a lock icon instead of a number.
   */
  readonly armorRestricted = computed(() => this.characterSheet()?.armorRestricted === true);

  readonly focusMax = computed(() => this.rawSheet()?.focusMax ?? 0);
  readonly markedFocus = computed(() => this.rawSheet()?.focusMarked ?? 0);
  readonly currentFavor = computed(() => this.rawSheet()?.favor ?? 0);

  /**
   * Martial Stances are granted by the Martial Artist subclass foundation feature "Stance
   * Fighter", so -- unlike Beastform -- the gate scans `subclassCards`, not `classes`.
   */
  readonly showMartialStances = computed(() => hasMartialStances(this.rawSheet()?.subclassCards));

  /** Warlock's Favor + Patron Die, gated on the "Patron's Pact" class feature. */
  readonly showWarlockResources = computed(() => hasWarlockResources(this.rawSheet()?.classes));

  /** Brawler's stored Combo Die, gated on the "Combo Strike" class feature. */
  readonly showBrawlerResources = computed(() => hasBrawlerResources(this.rawSheet()?.classes));

  /** Seraph's Prayer Dice, gated on the "Prayer Dice" class feature. */
  readonly showPrayerDice = computed(() => hasPrayerDice(this.rawSheet()?.classes));

  /** Divine Wielder's "Devout", which lets a Prayer Dice roll drop its lowest die. */
  readonly showDevoutToggle = computed(() => hasDevout(this.rawSheet()?.subclassCards));

  readonly prayerDice = computed<readonly PrayerDie[]>(() => this.rawSheet()?.prayerDice ?? []);

  /**
   * The Spellcast trait that sets how many Prayer Dice a roll produces. Null until both the raw
   * response and the view have loaded, which is also what keeps the panel from rendering a
   * misleading "+0" against a half-loaded sheet.
   */
  readonly prayerDiceSpellcastTrait = computed<SpellcastTrait | null>(() => {
    const raw = this.rawSheet();
    const view = this.characterSheet();
    if (!raw || !view) return null;
    return resolveSpellcastTrait(raw, view);
  });

  /** Combo Die is a player choice (once per tier) and is stored; it defaults to a d4 per the
   * printed rule until the player upgrades it via level-up. */
  readonly comboDie = computed(() => this.rawSheet()?.comboDie ?? 'D4');

  /** Patron Die has no player input, so it is derived from level rather than persisted. */
  readonly patronDie = computed(() => patronDieForLevel(this.rawSheet()?.level ?? 1));

  readonly knownMartialStances = computed(() => this.rawSheet()?.knownMartialStances ?? []);
  readonly activeMartialStanceId = computed(() => this.rawSheet()?.activeMartialStanceId ?? null);

  /**
   * The character-sheet endpoint's `?expand=transformationCard` always resolves the nested card
   * with an empty expand set server-side, so it never carries `features`/`questions` -- only the
   * 6 official cards exist, so the full catalog (already `?expand=features,questions`) is fetched
   * once and matched by id to fill those in, falling back to the sheet's bare card while that
   * fetch is pending or if it fails. The same catalog also backs the acquisition picker, since
   * "add" and "change" both need the full 6-card list regardless of what's currently attached.
   */
  readonly transformationCatalog = signal<TransformationCardResponse[]>([]);
  readonly transformationCatalogLoading = signal(false);
  readonly transformationCatalogError = signal(false);
  readonly transformationCard = computed(() => {
    const id = this.rawSheet()?.transformationCardId;
    if (id == null) return null;
    return this.transformationCatalog().find(c => c.id === id) ?? this.rawSheet()?.transformationCard ?? null;
  });
  /** Transformations are GM-granted: the panel stays hidden for everyone until the flag is set. */
  readonly transformationEnabled = computed(() => this.rawSheet()?.transformationEnabled ?? false);
  readonly transformationTokens = computed(() => this.rawSheet()?.transformationTokens ?? null);
  readonly wolfFormActive = computed(() => this.rawSheet()?.wolfFormActive ?? false);

  /** Read from the raw sheet, because the beta sheet's view depends on who is looking. */
  readonly isOwner = computed(() => {
    const sheet = this.rawSheet();
    const user = this.authService.user();
    return sheet !== null && user !== null && sheet.ownerId === user.id;
  });

  /** The campaign whose Journal the owner can open from here. */
  readonly journalCampaignId = computed(() => (this.isOwner() ? this.rawSheet()?.campaignId : undefined));

  /**
   * Deliberately the signed-in viewer rather than the sheet's owner: the inventory uses this to
   * decide whose homebrew the edit shortcut appears on, and a GM looking at a player's sheet may
   * well have written some of the gear on it.
   */
  readonly currentUserId = computed(() => this.authService.user()?.id ?? null);

  /**
   * Whether notes render at all -- driven entirely by what the backend sent, not a client-side
   * re-derivation of "who's allowed." The backend now includes `notes` (as `''` when genuinely
   * empty) only for an authorized viewer (owner or MODERATOR+) and omits the field entirely
   * otherwise, so presence alone is authoritative: an owner-or-moderator check here would just be
   * the same asymmetry bug this fix closes on the read side, re-introduced client-side, and would
   * silently drift the moment the backend's authorization rule changes.
   */
  readonly canAccessNotes = computed(() => this.characterSheet()?.notes !== undefined);

  /**
   * Companions: fetched separately via `CompanionService.getCompanions(characterSheetId)` rather
   * than an `?expand=companions` key on the sheet response -- core WP3 (which adds that expand,
   * plus `companionsEnabled`/`companionGrantedHopeSlots`) may not have landed yet when this runs,
   * and the dedicated companions endpoint is already live either way.
   */
  readonly companions = signal<CompanionApiResponse[]>([]);
  readonly companionsLoading = signal(false);
  /** Single in-flight flag, not per-companion -- mirrors `hfActionInFlight`'s shape rather than
   * tracking a saving `Set<number>`, since concurrent companion edits are rare. */
  readonly companionActionInFlight = signal(false);
  readonly companionError = signal<string | null>(null);

  /** Beastbound Ranger's "Companion" foundation feature -- see `hasCompanionFeature`'s doc for
   * why this is stricter than a name-only match. */
  readonly companionFeatureGranted = computed(() => hasCompanionFeature(this.rawSheet()?.subclassCards));
  readonly companionsEnabled = computed(() => this.rawSheet()?.companionsEnabled ?? false);
  /** A GM turning `companionsEnabled` off never hides an existing companion -- see companions
   * plan §3.4. */
  readonly showCompanionsSection = computed(() =>
    showCompanionPanel(this.companionFeatureGranted(), this.companionsEnabled(), this.companions().length));
  readonly canAddCompanion = computed(() => canCreateCompanion(this.companionFeatureGranted(), this.companionsEnabled()));
  readonly canManageCompanions = computed(() => this.isOwner() || this.authService.isAdmin());
  readonly companionGrantedHopeSlots = computed(() => this.rawSheet()?.companionGrantedHopeSlots ?? 0);
  /** "Battle-Bonded"/"Loyal Friend" verbatim reminders -- see `companionClassFeatureReminders`'s
   * doc. Computed once here (not per-companion) from the character's own subclass cards. Named
   * `companionFeatureReminders`, not the same as the imported util, so the arrow function below
   * unambiguously calls the util rather than shadowing itself. */
  readonly companionFeatureReminders = computed(() => companionClassFeatureReminders(this.rawSheet()?.subclassCards));
  /**
   * Whether a companion's Armored training can spend an Armor slot right now.
   *
   * Checks `armorRestricted()` explicitly rather than relying on `armorScore.modified` falling to
   * zero. That fallback is not a reliable signal: `ARMOR_SCORE` modifiers exist independently of
   * equipped armor (the Hope & Fear ancestry feature granting a permanent +1, and any homebrew
   * feature authored against the same target), so a character with a restricted armor can still
   * compute a non-zero score. Reading the number alone would leave the offer enabled, and clicking
   * it would be swallowed by the guard in `onCompanionMarkArmorInstead` -- marking neither Stress
   * nor Armor and closing the prompt, with nothing to tell the player why.
   */
  readonly companionArmorAvailable = computed(
    () => !this.armorRestricted() && this.markedArmor() < (this.characterSheet()?.armorScore.modified ?? 0),
  );
  /**
   * Non-null only while the equipped armor is restricted -- passed down through `CompanionPanel`
   * so the Armored training's "mark Armor instead" offer can stay visible but disabled, with an
   * explanation, rather than silently vanishing. Threading a pre-built label down, rather than a
   * bare boolean, keeps `lockedStatLabel`'s wording as the single definition instead of a second
   * copy in `CompanionCard`.
   */
  readonly armorInsteadUnavailableReason = computed(() =>
    this.armorRestricted() ? this.lockedStatLabel('Mark Armor Instead') : null,
  );

  readonly notesExpanded = signal(false);
  readonly notesSavedAt = signal<number | null>(null);

  readonly currentNotes = computed(() => this.rawSheet()?.notes ?? '');
  readonly notesCharCount = computed(() => this.currentNotes().length);
  readonly isSavingNotes = computed(() => this.savingSections().has('notes'));

  readonly canLevelUp = computed(() => {
    const sheet = this.characterSheet();
    return this.isOwner() && sheet !== null && sheet.level < 10;
  });

  readonly canLevelDown = computed(() => {
    const sheet = this.characterSheet();
    return this.isOwner() && sheet !== null && sheet.level >= 10;
  });

  /**
   * Beastform is a class feature, not a per-character unlock, so the reference section shows
   * whenever ANY of the character's classes grants it. Scanning `classes` rather than the
   * deprecated singular `class` is what makes this multiclass-safe, and keying off the feature
   * name rather than "Druid" is what makes it work for homebrew/expansion classes.
   */
  readonly showBeastforms = computed(() => hasBeastformFeature(this.rawSheet()?.classes));

  private readonly weaponEquipConstraints = computed(() => {
    const raw = this.rawSheet();
    const weapons = raw?.inventoryWeapons ?? [];
    const primarySlotOccupied = weapons.some(w => w.slot === 'PRIMARY');
    const secondarySlotOccupied = weapons.some(w => w.slot === 'SECONDARY');
    const twoHandedEquipped = weapons.some(
      w => (w.slot === 'PRIMARY' || w.slot === 'SECONDARY') && w.weapon?.burden === 'TWO_HANDED'
    );
    return { primarySlotOccupied, secondarySlotOccupied, twoHandedEquipped };
  });

  readonly weaponConstraints = computed(() => this.weaponEquipConstraints());

  readonly canEquipPrimaryWeapon = computed(() => {
    const c = this.weaponEquipConstraints();
    return !c.primarySlotOccupied && !c.twoHandedEquipped;
  });

  readonly canEquipSecondaryWeapon = computed(() => {
    const c = this.weaponEquipConstraints();
    return !c.secondarySlotOccupied && !c.twoHandedEquipped;
  });

  canEquipWeaponInSlot(weapon: WeaponDisplay, slot: 'primary' | 'secondary'): boolean {
    const c = this.weaponEquipConstraints();
    if (weapon.burden === 'TWO_HANDED') {
      return slot === 'primary' && !c.primarySlotOccupied && !c.secondarySlotOccupied && !c.twoHandedEquipped;
    }
    if (c.twoHandedEquipped) return false;
    if (slot === 'primary') return !c.primarySlotOccupied;
    return !c.secondarySlotOccupied;
  }

  readonly canEquipArmor = computed(() => {
    const raw = this.rawSheet();
    if (!raw) return false;
    return !(raw.inventoryArmors ?? []).some(a => a.equipped);
  });

  constructor() {
    inject(UnsavedChanges).watch(this);
    keepScrollPlace(() => this.characterSheet() !== null);
    effect(() => {
      // Nothing is left to lose, so go where the player was heading.
      if (this.answerLeaving() && !this.failedText()) this.onLeavingAnswered(true);
    });
  }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (isNaN(id) || id <= 0) {
      this.error.set(true);
      this.loading.set(false);
      return;
    }
    this.loadCharacterSheet(id);
    this.initSavePipelines();
  }

  /** What to ask for with the sheet. `CharacterSheetBeta` adds to it. */
  protected expandFields(): string[] {
    return [
      'experiences',
      'communityCards',
      'ancestryCards',
      'class',
      'subclassCards',
      'domainCards',
      'inventoryWeapons',
      'inventoryArmors',
      'inventoryItems',
      'features',
      'questions',
      'costTags',
      'modifiers',
      'transformationCard',
      'knownMartialStances',
      'activeMartialStance',
    ];
  }

  /**
   * What the sheet shows for a response. `CharacterSheetBeta` adds the bonuses from domain cards, and
   * keeps cards and Experiences in a fixed order.
   */
  protected toView(raw: CharacterSheetResponse): CharacterSheetView {
    return mapToCharacterSheetView(raw);
  }

  protected loadCharacterSheet(id: number): void {
    this.reloadSaved(id).subscribe({
      next: () => {
        this.saveNotice.set(null);
        this.loading.set(false);
        this.loadTransformationCatalog();
        this.loadCompanions(id);
      },
      error: () => {
        // A sheet that is already open can hold values that aren't saved, so it has to stay.
        if (this.rawSheet()) this.saveNotice.set('The sheet could not be loaded again. Some of it may be out of date.');
        else this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  private loadCompanions(characterSheetId: number): void {
    this.companionsLoading.set(true);
    this.companionService.getCompanions(characterSheetId).subscribe({
      next: list => {
        this.companions.set(list);
        this.companionsLoading.set(false);
      },
      error: () => {
        this.companionsLoading.set(false);
      },
    });
  }

  /** Applies a `ResourceTracker`'s already-resolved `markedChange` value and queues the save. */
  setResourceMarked(resource: 'hp' | 'stress' | 'hope' | 'armor' | 'focus', newValue: number): void {
    switch (resource) {
      case 'hp': this.edit({ hitPointMarked: newValue }); break;
      case 'stress': this.edit({ stressMarked: newValue }); break;
      case 'hope': this.edit({ hopeMarked: newValue }); break;
      case 'armor': this.edit({ armorMarked: newValue }); break;
      case 'focus': this.edit({ focusMarked: newValue }); break;
    }
  }

  /**
   * Loaded unconditionally (not only when a card is already attached) because the empty-state
   * "Choose a transformation" picker needs the full catalog too -- a character with nothing attached
   * still has an entry point that requires the same 6-card list.
   */
  private loadTransformationCatalog(): void {
    this.transformationCatalogLoading.set(true);
    this.transformationCardService.getAllTransformationCards().subscribe({
      next: cards => {
        this.transformationCatalog.set(cards);
        this.transformationCatalogLoading.set(false);
      },
      error: () => {
        this.transformationCatalogError.set(true);
        this.transformationCatalogLoading.set(false);
      },
    });
  }

  /**
   * Rolls Instinct-many d6 through the shared client-side dice roller and gains Focus equal to
   * the HIGHEST single die -- not a sum, and not simply refilling to max. There is deliberately no
   * backend endpoint for this: every roll in the app is client-side, with the server only storing
   * the result.
   */
  refreshFocus(): void {
    if (!this.isOwner()) return;
    const result = rollFocusRefresh(
      this.rawSheet()?.instinctModifier ?? 0,
      this.focusMax(),
      (sides, count) => this.rollFaces(sides, count),
    );
    this.lastFocusRoll.set(result.highest);
    this.edit({ focusMarked: result.focus });
  }

  /** Adapts the dice service to the plain `(sides, count) => faces` shape the pure utils want,
   * keeping the `DiceType` cast in one place. */
  private rollFaces(sides: number, count: number): readonly number[] {
    return this.diceRollerService
      .roll({ dice: [{ type: `d${sides}` as DiceType, count }], includeDuality: false })
      .diceResults.map(d => d.value);
  }

  /**
   * Seraph "Prayer Dice": rolls a fresh set for a new session, replacing whatever was on the sheet.
   * Like `refreshFocus`, this rolls through the shared client-side roller and deliberately skips
   * the roll overlay -- the dice land on the sheet rather than in the roll log.
   *
   * The rules clear Prayer Dice at the end of a *session*, not on a rest, so this is a manual
   * control and the rest workflow does not touch it.
   */
  onRollPrayerDice(): void {
    if (!this.isOwner() || !this.prayerDiceSpellcastTrait()) return;
    this.edit({ prayerDice: this.rollNewPrayerDice() });
  }

  /** Rolls a new set and shows how it was rolled. The caller puts the dice on the sheet. */
  protected rollNewPrayerDice(): PrayerDie[] {
    const result = rollPrayerDice(
      this.prayerDiceSpellcastTrait()?.value ?? 0,
      this.showDevoutToggle() && this.useDevout(),
      (sides, count) => this.rollFaces(sides, count),
    );
    this.lastPrayerDiceRoll.set({
      rolledCount: result.rolled.length,
      dropped: result.dropped,
    });
    return [...result.dice];
  }

  /** Marks a Prayer Die spent, or puts a mistakenly-spent one back. */
  onTogglePrayerDie(index: number): void {
    if (!this.isOwner()) return;
    // Drop the roll report: it describes the roll, not the spend, and leaving it set would make the
    // panel's live region re-announce the whole roll every time a die is toggled.
    this.lastPrayerDiceRoll.set(null);
    this.edit({ prayerDice: [...togglePrayerDieSpent(this.prayerDice(), index)] });
  }

  setUseDevout(use: boolean): void {
    this.useDevout.set(use);
  }

  adjustFavor(amount: number): void {
    this.edit({ favor: this.currentFavor() + amount });
  }

  onActivateMartialStance(stanceId: number): void {
    const raw = this.rawSheet();
    if (!raw || !this.isOwner() || this.hfActionInFlight()) return;
    if (raw.activeMartialStanceId === stanceId) return;

    const focusBefore = this.markedFocus();
    if (focusBefore < 1) return;
    const newFocus = focusBefore - 1;
    const activeStance = this.knownMartialStances().find(s => s.id === stanceId) ?? null;

    this.savePanelAction(
      { activeMartialStanceId: stanceId, activeMartialStance: activeStance ?? undefined, focusMarked: newFocus },
      { activeMartialStanceId: stanceId, focusMarked: newFocus },
    );
  }

  onClearMartialStance(): void {
    const raw = this.rawSheet();
    if (!raw || !this.isOwner() || this.hfActionInFlight()) return;

    this.savePanelAction(
      { activeMartialStanceId: undefined, activeMartialStance: undefined },
      { clearActiveMartialStance: true },
    );
  }

  onTransformationTokensChange(newTokens: number): void {
    const raw = this.rawSheet();
    if (!raw || !this.isOwner() || this.hfActionInFlight()) return;

    this.savePanelAction({ transformationTokens: newTokens });
  }

  onWolfFormToggle(active: boolean): void {
    const raw = this.rawSheet();
    if (!raw || !this.isOwner() || this.hfActionInFlight()) return;

    this.savePanelAction({ wolfFormActive: active });
  }

  /**
   * Handles both "Choose a transformation" and "Change" -- per "A PC can have only one
   * transformation," a selection always replaces the single FK, it never appends to a
   * collection.
   */
  onTransformationSelected(cardId: number): void {
    const raw = this.rawSheet();
    if (!raw || !this.isOwner() || this.hfActionInFlight()) return;
    if (raw.transformationCardId === cardId) return;

    this.savePanelAction(
      { transformationCardId: cardId, transformationCard: undefined },
      { transformationCardId: cardId },
    );
  }

  onTransformationRemoved(): void {
    const raw = this.rawSheet();
    if (!raw || !this.isOwner() || this.hfActionInFlight()) return;
    if (raw.transformationCardId == null) return;

    this.savePanelAction(
      { transformationCardId: undefined, transformationCard: undefined },
      { clearTransformationCard: true },
    );
  }

  /** Saves a stance or transformation change, with the panel controls disabled until it settles. */
  private savePanelAction(values: SheetValues, request?: UpdateCharacterSheetRequest): void {
    this.hfActionInFlight.set(true);
    this.saveOrSay(values, request)
      .pipe(finalize(() => this.hfActionInFlight.set(false)))
      .subscribe();
  }

  /** For a change without a message of its own. */
  private saveOrSay(values: SheetValues, request?: UpdateCharacterSheetRequest): Observable<unknown> {
    this.saveNotice.set(null);
    return this.save(values, request).pipe(catchError(() => {
      const wentBack = (Object.keys(values) as SheetField[]).filter(field => !this.isUnsaved(field));
      this.saveNotice.set(`Not saved: ${fieldNames(wentBack)}. The sheet shows what was there before.`);
      return EMPTY;
    }));
  }

  formatModifier(value: number): string {
    return value >= 0 ? `+${value}` : `${value}`;
  }

  /** The accessible label behind a locked header stat's lock icon. The copy itself lives in
   * `daggerheart-card.model.ts` so this reads identically to every other locked face on the sheet. */
  lockedStatLabel(statLabel: string): string {
    return `${statLabel} unavailable. ${restrictedCardMessage(this.characterSheet()?.activeArmor?.expansionName)}`;
  }

  toggleCard(id: number): void {
    this.expandedCardIds.update(set => {
      const next = new Set(set);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  isCardExpanded(id: number): boolean {
    return this.expandedCardIds().has(id);
  }

  getSubSkills(traitName: string): string[] {
    return TRAIT_SUBSKILLS[traitName] ?? [];
  }

  adjustGold(amount: number): void {
    this.edit({ gold: this.currentGold() + amount });
  }

  onNotesInput(event: Event): void {
    if (!this.canAccessNotes()) return;
    const value = (event.target as HTMLTextAreaElement).value;
    const capped = value.length > 10000 ? value.slice(0, 10000) : value;
    this.notesSavedAt.set(null);
    this.edit({ notes: capped });
  }

  toggleNotesExpanded(): void {
    this.notesExpanded.update(open => !open);
  }

  canEquipCard(): boolean {
    const sheet = this.characterSheet();
    return sheet !== null && sheet.equippedDomainCards.length < sheet.maxEquippedDomainCards;
  }

  onVaultCard(cardId: number): void {
    this.swapDomainCard(cardId, 'to-vault');
  }

  onEquipCard(cardId: number): void {
    this.swapDomainCard(cardId, 'to-equipped');
  }

  isWeaponEquipped(weaponId: number): 'primary' | 'secondary' | null {
    const raw = this.rawSheet();
    if (!raw) return null;
    const entry = (raw.inventoryWeapons ?? []).find(w => w.weaponId === weaponId && w.equipped);
    if (!entry) return null;
    return entry.slot === 'PRIMARY' ? 'primary' : 'secondary';
  }

  isArmorEquipped(armorId: number): boolean {
    const raw = this.rawSheet();
    if (!raw) return false;
    return (raw.inventoryArmors ?? []).some(a => a.armorId === armorId && a.equipped);
  }

  onEquipWeapon(event: InventoryEquipWeaponEvent): void {
    const raw = this.rawSheet();
    if (!raw || this.swapInFlight()) return;

    const targetEntry = (raw.inventoryWeapons ?? []).find(w => w.id === event.inventoryEntryId);
    if (!targetEntry || targetEntry.equipped) return;

    const { primarySlotOccupied, secondarySlotOccupied, twoHandedEquipped } = this.weaponEquipConstraints();
    const isTwoHanded = targetEntry.weapon?.burden === 'TWO_HANDED';

    let ruleError: string | null = null;
    if (isTwoHanded && (event.slot === 'secondary' || primarySlotOccupied || secondarySlotOccupied || twoHandedEquipped)) {
      ruleError = 'Two-handed weapons need both slots free. Unequip your other weapon first.';
    } else if (twoHandedEquipped) {
      ruleError = 'A two-handed weapon is already equipped. Unequip it before equipping another weapon.';
    } else if (event.slot === 'primary' && primarySlotOccupied) {
      ruleError = 'Unequip your current primary weapon before equipping a new one.';
    } else if (event.slot === 'secondary' && secondarySlotOccupied) {
      ruleError = 'Unequip your current secondary weapon before equipping a new one.';
    }

    if (ruleError) {
      this.inventoryError.set(ruleError);
      return;
    }

    const apiSlot = event.slot === 'primary' ? 'PRIMARY' as const : 'SECONDARY' as const;
    const updatedWeapons = (raw.inventoryWeapons ?? []).map(w => {
      if (w.id === event.inventoryEntryId) {
        return { ...w, equipped: true, slot: apiSlot };
      }
      return w;
    });

    this.swapInFlight.set(true);

    this.saveInventory({ inventoryWeapons: updatedWeapons })
      .subscribe({
        next: () => {
          this.inventoryError.set(null);
          this.swapInFlight.set(false);
        },
        error: () => {
          this.inventoryError.set('Could not equip weapon. Please try again.');
          this.swapInFlight.set(false);
        },
      });
  }

  onUnequipWeapon(slot: 'primary' | 'secondary'): void {
    const raw = this.rawSheet();
    if (!raw || this.swapInFlight()) return;

    const apiSlot = slot === 'primary' ? 'PRIMARY' : 'SECONDARY';
    const updatedWeapons = (raw.inventoryWeapons ?? []).map(w => {
      if (w.slot === apiSlot) {
        return { ...w, equipped: false, slot: undefined };
      }
      return w;
    });

    this.swapInFlight.set(true);

    this.saveInventory({ inventoryWeapons: updatedWeapons })
      .subscribe({
        next: () => {
          this.inventoryError.set(null);
          this.swapInFlight.set(false);
        },
        error: () => {
          this.inventoryError.set('Could not unequip weapon. Please try again.');
          this.swapInFlight.set(false);
        },
      });
  }

  onEquipArmor(event: InventoryEquipArmorEvent): void {
    const raw = this.rawSheet();
    if (!raw || this.swapInFlight()) return;

    const updatedArmors = (raw.inventoryArmors ?? []).map(a => {
      if (a.id === event.inventoryEntryId) {
        return { ...a, equipped: true };
      }
      return a;
    });

    this.swapInFlight.set(true);

    this.saveInventory({ inventoryArmors: updatedArmors })
      .subscribe({
        next: () => {
          this.inventoryError.set(null);
          this.swapInFlight.set(false);
        },
        error: () => {
          this.inventoryError.set('Could not equip armor. Please try again.');
          this.swapInFlight.set(false);
        },
      });
  }

  onUnequipArmor(): void {
    const raw = this.rawSheet();
    if (!raw || this.swapInFlight()) return;

    const updatedArmors = (raw.inventoryArmors ?? []).map(a => ({
      ...a,
      equipped: false,
    }));

    this.swapInFlight.set(true);

    this.saveInventory({ inventoryArmors: updatedArmors })
      .subscribe({
        next: () => {
          this.inventoryError.set(null);
          this.swapInFlight.set(false);
        },
        error: () => {
          this.inventoryError.set('Could not unequip armor. Please try again.');
          this.swapInFlight.set(false);
        },
      });
  }

  onAddInventoryItem(event: { type: 'weapon' | 'armor' | 'loot'; item: unknown }): void {
    const raw = this.rawSheet();
    if (!raw) return;

    const tempEntryId = this.nextTempInventoryId--;
    let changed: InventoryValues;

    if (event.type === 'weapon') {
      const weapon = event.item as WeaponResponse;
      const newEntry: InventoryWeaponResponse = {
        id: tempEntryId,
        weaponId: weapon.id,
        equipped: false,
        weapon: weapon as unknown as CsWeaponResponse,
      };
      const updatedWeapons = [...(raw.inventoryWeapons ?? []), newEntry];
      changed = { inventoryWeapons: updatedWeapons };
    } else if (event.type === 'armor') {
      const armor = event.item as ArmorResponse;
      const newEntry: InventoryArmorResponse = {
        id: tempEntryId,
        armorId: armor.id,
        equipped: false,
        armor: armor as unknown as CsArmorResponse,
      };
      const updatedArmors = [...(raw.inventoryArmors ?? []), newEntry];
      changed = { inventoryArmors: updatedArmors };
    } else {
      const loot = event.item as LootApiResponse;
      const newEntry: InventoryLootResponse = { id: tempEntryId, lootId: loot.id, loot };
      const updatedItems = [...(raw.inventoryItems ?? []), newEntry];
      changed = { inventoryItems: updatedItems };
    }

    this.saveInventory(changed).subscribe({
      next: () => {
        this.inventoryError.set(null);
        this.loadCharacterSheet(raw.id);
      },
      error: () => {
        this.inventoryError.set(`Could not add ${event.type}. Please try again.`);
      },
    });
  }

  setCreatingItemKind(kind: ItemKind | null): void {
    this.creatingItemKind.set(kind);
  }

  /** Homebrew reaches the inventory the same way a catalogue pick does -- see the handler above. */
  onCustomItemCreated(event: ItemCreatedEvent): void {
    this.creatingItemKind.set(null);
    this.onAddInventoryItem(event);
  }

  /**
   * Leaves the sheet for the item builder. A full navigation rather than a modal: edits to an
   * item apply everywhere it is equipped, not just on this sheet, and the routed editor is the
   * place that already says so.
   */
  onEditInventoryItem(event: InventoryEditEvent): void {
    // Hands the builder this sheet's URL so its back link and Cancel return here rather than
    // dropping the user in the codex, which is where the builder goes when nobody says otherwise.
    this.router.navigate([itemEditPath(event.type, event.itemId)], {
      queryParams: { returnTo: this.router.url },
    });
  }

  onRemoveInventoryItem(event: InventoryRemoveEvent): void {
    const raw = this.rawSheet();
    if (!raw) return;

    let changed: InventoryValues;

    if (event.type === 'weapon') {
      const updatedWeapons = (raw.inventoryWeapons ?? []).filter(w => w.id !== event.inventoryEntryId);
      changed = { inventoryWeapons: updatedWeapons };
    } else if (event.type === 'armor') {
      const updatedArmors = (raw.inventoryArmors ?? []).filter(a => a.id !== event.inventoryEntryId);
      changed = { inventoryArmors: updatedArmors };
    } else {
      const updatedItems = (raw.inventoryItems ?? []).filter(i => i.id !== event.inventoryEntryId);
      changed = { inventoryItems: updatedItems };
    }

    this.saveInventory(changed).subscribe({
      next: () => {
        this.inventoryError.set(null);
        this.loadCharacterSheet(raw.id);
      },
      error: () => {
        this.inventoryError.set(`Could not remove ${event.type}. Please try again.`);
      },
    });
  }

  private saveInventory(changed: InventoryValues): Observable<unknown> {
    return this.save(changed, {
      inventoryWeapons: changed.inventoryWeapons?.map(w => ({
        weaponId: w.weaponId,
        equipped: w.equipped,
        ...(w.slot ? { slot: w.slot } : {}),
      })),
      inventoryArmors: changed.inventoryArmors?.map(a => ({
        armorId: a.armorId,
        equipped: a.equipped,
      })),
      inventoryItems: changed.inventoryItems?.map(i => ({ lootId: i.lootId })),
    });
  }

  onDismissInventoryError(): void {
    this.inventoryError.set(null);
  }

  private swapDomainCard(cardId: number, direction: 'to-vault' | 'to-equipped'): void {
    const cardIds = this.swappedCardIds(cardId, direction);
    if (!cardIds || this.swapInFlight()) return;

    this.swapInFlight.set(true);

    this.saveOrSay(cardIds).pipe(finalize(() => this.swapInFlight.set(false))).subscribe();
  }

  /** The loadout and vault once the card has moved, or null when it can't. */
  protected swappedCardIds(
    cardId: number,
    direction: 'to-vault' | 'to-equipped',
  ): Pick<SheetValues, 'equippedDomainCardIds' | 'vaultDomainCardIds'> | null {
    const sheet = this.characterSheet();
    if (!sheet) return null;

    const equipped = [...sheet.equippedDomainCards];
    const vault = [...sheet.vaultDomainCards];

    if (direction === 'to-vault') {
      const idx = equipped.findIndex(c => c.id === cardId);
      if (idx === -1) return null;
      const [card] = equipped.splice(idx, 1);
      vault.push(card);
    } else {
      if (equipped.length >= sheet.maxEquippedDomainCards) return null;
      const idx = vault.findIndex(c => c.id === cardId);
      if (idx === -1) return null;
      const [card] = vault.splice(idx, 1);
      equipped.push(card);
    }

    return {
      equippedDomainCardIds: equipped.map(c => c.id),
      vaultDomainCardIds: vault.map(c => c.id),
    };
  }

  /**
   * Companion CRUD/Training orchestration. Unlike HP/Stress/Hope/Armor, these are their own REST
   * resource (not sheet PUT fields), so each action is an immediate optimistic write + rollback
   * on error, mirroring `swapDomainCard`'s shape rather than the `debounceTime` save pipelines
   * below -- there is no continuous-typing scenario here to coalesce, and per-companion
   * debouncing would need one `Subject` per companion id for no real benefit.
   */
  onCompanionCreated(submission: CompanionCreateSubmission): void {
    if (!this.canManageCompanions()) return;
    this.companionActionInFlight.set(true);
    this.companionError.set(null);
    this.companionService.createCompanion(submission.payload).subscribe({
      next: created => {
        this.companions.update(list => [...list, created]);
        this.companionActionInFlight.set(false);
        this.createCompanionExperiences(created.id, submission.experiences);
      },
      error: () => {
        this.companionActionInFlight.set(false);
        this.companionError.set('Failed to create companion.');
      },
    });
  }

  private createCompanionExperiences(companionId: number, experiences: Experience[]): void {
    for (const exp of experiences.filter(isExperienceComplete)) {
      this.characterSheetService.createExperience({
        companionId,
        description: exp.name,
        modifier: exp.modifier!,
      }).subscribe({
        next: created => {
          this.companions.update(list => list.map(c => c.id === companionId
            ? {
                ...c,
                experiences: [
                  ...(c.experiences ?? []),
                  { id: created.id, companionId, description: created.description, modifier: created.modifier },
                ],
              }
            : c));
        },
        error: () => { /* best-effort: the companion itself already exists either way */ },
      });
    }
  }

  onCompanionUpdated(submission: CompanionUpdateSubmission): void {
    if (!this.canManageCompanions()) return;
    const snapshot = this.companions().find(c => c.id === submission.id);
    this.companionActionInFlight.set(true);
    this.companionError.set(null);
    this.companionService.updateCompanion(submission.id, submission.payload).subscribe({
      next: updated => {
        this.companions.update(list => list.map(c => c.id === updated.id ? updated : c));
        this.companionActionInFlight.set(false);
      },
      error: () => {
        this.companionActionInFlight.set(false);
        this.companionError.set('Failed to update companion.');
        if (snapshot) this.companions.update(list => list.map(c => c.id === snapshot.id ? snapshot : c));
      },
    });
  }

  onCompanionDeleted(companionId: number): void {
    if (!this.canManageCompanions()) return;
    const previous = this.companions();
    this.companionActionInFlight.set(true);
    this.companionError.set(null);
    this.companions.update(list => list.filter(c => c.id !== companionId));
    this.companionService.deleteCompanion(companionId).subscribe({
      next: () => this.companionActionInFlight.set(false),
      error: () => {
        this.companionActionInFlight.set(false);
        this.companionError.set('Failed to delete companion.');
        this.companions.set(previous);
      },
    });
  }

  onCompanionStressChanged(event: CompanionStressChangedEvent): void {
    if (!this.canManageCompanions()) return;
    const snapshot = this.companions().find(c => c.id === event.companionId);
    if (!snapshot) return;
    this.companions.update(list => list.map(c => c.id === event.companionId ? { ...c, stressMarked: event.stressMarked } : c));
    this.companionService.updateCompanion(event.companionId, { stressMarked: event.stressMarked }).subscribe({
      error: () => {
        this.companionError.set('Failed to update Stress.');
        this.companions.update(list => list.map(c => c.id === snapshot.id ? snapshot : c));
      },
    });
  }

  /**
   * Routes through the existing Armor pipeline (`setResourceMarked`) rather than a
   * companion-specific one -- see recon §7. The `armorRestricted` guard is defense in depth, not
   * the primary control -- the button that fires this is already `disabled` in that case
   * (`companion-card.html`), so this only matters if something reaches the handler another way.
   */
  onCompanionMarkArmorInstead(): void {
    if (this.armorRestricted()) return;
    const max = this.characterSheet()?.armorScore.modified ?? 0;
    this.setResourceMarked('armor', Math.min(this.markedArmor() + 1, max));
  }

  onDismissCompanionError(): void {
    this.companionError.set(null);
  }

  /** Decides when the request of a change goes out. `CharacterSheetBeta` makes it wait its turn. */
  protected readonly send: SendRequest = answeredInTime;

  /**
   * Shows `values` at once and saves them together in one request. If the save fails they go back
   * to the last saved values. `request` is only needed where the endpoint wants something other
   * than the values shown.
   *
   * An edit still waiting to be saved is already part of the values shown, so this save carries it.
   * If the save fails, the edit is shown and queued again on its own.
   */
  protected save(
    values: SheetValues,
    request: UpdateCharacterSheetRequest = values,
    send = this.send,
  ): Observable<unknown> {
    const carriedEdits = this.takeWaitingEdits(Object.keys(values) as SheetField[]);
    return this.showUntilSettled(
      values,
      send(this.characterSheetService.updateCharacterSheet(this.rawSheet()!.id, request)),
      () => values,
    ).pipe(tap({
      error: () => {
        this.stopShowing(values);
        this.lostValues = { ...this.lostValues, ...values };
        this.edit(pickFields(carriedEdits, field => !this.isUnsaved(field)));
      },
    }));
  }

  /**
   * Loads the saved values. Changes still waiting to be saved stay on screen, and so does a value
   * that was accepted while this was loading, because the answer may be older than that.
   */
  protected reloadSaved(id = this.rawSheet()!.id): Observable<unknown> {
    const acceptedBefore = new Map(this.acceptedSaves);
    return this.characterSheetService.getCharacterSheet(id, this.expandFields()).pipe(
      tap(loaded => this.savedSheet.update(sheet => ({
        ...loaded,
        ...pickFields(sheet ?? {}, field => this.acceptedSaves.get(field) !== acceptedBefore.get(field)),
      }))),
    );
  }

  private saveEdits(edits: SheetValues): Observable<unknown> {
    const { id } = this.rawSheet()!;
    const { notes } = edits;
    const saved$ = notes === undefined
      ? this.showUntilSettled(edits, this.send(answeredInTime(this.characterSheetService.updateCharacterSheet(id, edits))), () => edits)
      : this.showUntilSettled(
        edits,
        answeredInTime(this.characterSheetService.updateCharacterSheetNotes(id, { notes })),
        response => ({ notes: response.notes ?? '' }),
      );
    return saved$.pipe(tap({ error: () => this.keepFailed(edits) }));
  }

  /** Leaves edits on screen that couldn't be saved. A newer value of the same field is sent by itself. */
  private keepFailed(edits: SheetValues): void {
    const failed = pickFields(edits, field => this.unsavedValues()[field] === edits[field]);
    this.waitingEdits = { ...this.waitingEdits, ...failed };
    this.failedFields.update(fields => [...new Set([...fields, ...Object.keys(failed) as SheetField[]])]);
  }

  retryFailedEdits(): void {
    const failed = pickFields(this.waitingEdits, field => this.failedFields().includes(field));
    this.failedFields.set([]);
    this.edited$.next(failed);
    this.saveTyped();
  }

  /** What is still being saved goes on after the page is left, so only a failed edit is asked about. */
  canLeave(): boolean | Promise<boolean> {
    this.onLeavingAnswered(false);
    if (!this.failedText() || !this.authService.user()) return true;
    return new Promise(resolve => this.answerLeaving.set(resolve));
  }

  onLeavingAnswered(leave: boolean): void {
    if (leave) {
      this.stopShowing(this.takeWaitingEdits(this.failedFields()));
      this.failedFields.set([]);
    }
    this.answerLeaving()?.(leave);
    this.answerLeaving.set(null);
  }

  /** The browser cuts off what is on its way, so it has to ask. Until the player answers, most edits are saved. */
  onBeforeUnload(event: BeforeUnloadEvent): void {
    this.saveTyped();
    if (this.authService.user() && (this.isSaving() || this.failedText())) event.preventDefault();
  }

  private showUntilSettled(
    sent: SheetValues,
    request$: Observable<CharacterSheetResponse>,
    confirmed: (response: CharacterSheetResponse) => SheetValues,
  ): Observable<unknown> {
    const saveNumber = ++this.lastSaveNumber;
    this.unsavedValues.update(unsaved => ({ ...unsaved, ...sent }));
    return request$.pipe(tap({
      next: response => {
        this.accept(confirmed(response), saveNumber);
        this.stopShowing(sent);
      },
    }));
  }

  /** From the edit on, so also during the pause before it is sent. A failed edit waits for the player instead. */
  isSaving(): boolean {
    const isIdle = (field: string) => field in this.waitingEdits && this.failedFields().includes(field as SheetField);
    return Object.keys(this.unsavedValues()).some(field => !isIdle(field));
  }

  unsavedText(): string {
    const names = fieldNames(Object.keys({ ...this.lostValues, ...this.unsavedValues() }) as SheetField[]);
    return names && `${this.rawSheet()?.name} (${names})`;
  }

  saveTyped(): void {
    this.pauseEnded$.next();
  }

  /** Answers can arrive out of order, so a value is ignored if a newer save of it was accepted. */
  private accept(values: SheetValues, saveNumber: number): void {
    const newest = pickFields(values, field => saveNumber > (this.acceptedSaves.get(field) ?? 0));
    (Object.keys(newest) as SheetField[]).forEach(field => this.acceptedSaves.set(field, saveNumber));
    this.savedSheet.update(sheet => sheet && { ...sheet, ...newest });
    this.lostValues = pickFields(this.lostValues, field => !(field in values));
    this.failedFields.update(fields => fields.filter(field => !(field in values)));
  }

  /** Goes back to showing the saved value of each field, unless it has changed since it was sent. */
  private stopShowing(sent: SheetValues): void {
    this.unsavedValues.update(unsaved =>
      pickFields(unsaved, field => !(field in sent) || unsaved[field] !== sent[field]));
  }

  /** Shows `values` at once and saves them after a pause in editing. Does nothing for a reader. */
  private edit(values: SheetValues): void {
    if (!('notes' in values) && !this.isOwner()) return;
    this.unsavedValues.update(unsaved => ({ ...unsaved, ...values }));
    this.waitingEdits = { ...this.waitingEdits, ...values };
    this.edited$.next(values);
  }

  private takeWaitingEdits(fields: readonly SheetField[]): SheetValues {
    const taken = pickFields(this.waitingEdits, field => fields.includes(field));
    this.waitingEdits = pickFields(this.waitingEdits, field => !fields.includes(field));
    return taken;
  }

  private initSavePipelines(): void {
    for (const section of Object.keys(SECTION_FIELDS) as SaveSection[]) {
      this.edited$.pipe(
        filter(values => SECTION_FIELDS[section].some(field => field in values)),
        // Must come before `debounce`: ending the source there sends a waiting edit at once, so
        // leaving the sheet doesn't lose it. Saves already queued or in flight still finish.
        takeUntilDestroyed(this.destroyRef),
        debounce(() => race(timer(800), this.pauseEnded$)),
        // Not `switchMap`: cancelling a request doesn't stop the server from applying it.
        concatMap(() => this.saveSection(section)),
      ).subscribe();
    }
  }

  private saveSection(section: SaveSection): Observable<unknown> {
    const edits = this.takeWaitingEdits(SECTION_FIELDS[section]);
    if (Object.keys(edits).length === 0) return EMPTY;
    // The player's session can have ended since the edit.
    if (!(section === 'notes' ? this.canAccessNotes() : this.isOwner())) {
      this.keepFailed(edits);
      return EMPTY;
    }

    this.markSaving(section);
    return this.saveEdits(edits).pipe(
      tap(() => { if (section === 'notes' && !this.isUnsaved('notes')) this.notesSavedAt.set(Date.now()); }),
      catchError(() => EMPTY),
      finalize(() => this.clearSaving(section)),
    );
  }

  private isUnsaved(field: SheetField): boolean {
    return field in this.unsavedValues();
  }

  private markSaving(section: SaveSection): void {
    this.savingSections.update(s => { const n = new Set(s); n.add(section); return n; });
  }

  private clearSaving(section: SaveSection): void {
    this.savingSections.update(s => { const n = new Set(s); n.delete(section); return n; });
  }
}
