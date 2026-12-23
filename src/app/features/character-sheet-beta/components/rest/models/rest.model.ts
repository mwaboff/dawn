import { ActionSource, BreakSummaryLine, SheetUpdate } from '../../../models/card-action.model';

export type RestType = 'short' | 'long';

export type RestMoveId =
  | 'tendToWounds'
  | 'clearStress'
  | 'repairArmor'
  | 'prepare'
  | 'tendToAllWounds'
  | 'clearAllStress'
  | 'repairAllArmor'
  | 'workOnAProject'
  | 'showTribute'
  | 'refocus';

/**
 * Who a targetable move is aimed at. An ally's sheet is not this sheet, so `'ally'` spends the
 * move and reports the roll but changes nothing here.
 */
export type RestMoveTarget = 'self' | 'ally';

/** A gate the sheet already computes. The catalogue never re-derives class membership itself. */
export type RestMoveRequirement = 'warlockResources' | 'martialStances';

/**
 * What a companion's Creature Comfort training does this rest: "you can gain a Hope or you can both
 * clear a Stress" (core-01:1355). A companion missing from the elections map simply didn't use it.
 */
export type CreatureComfortChoice = 'hope' | 'stress';

/** Per-companion Creature Comfort elections, keyed by companion id. */
export type CreatureComfortChoices = Readonly<Record<number, CreatureComfortChoice>>;

/**
 * One companion as a rest sees it.
 *
 * `stressMax` is the Training-adjusted maximum the backend derives (base + 1 per Resilient), never
 * the printed base -- clearing has to measure against the track the player actually has.
 */
export interface RestCompanionState {
  readonly id: number;
  readonly name: string;
  readonly stressMarked: number;
  readonly stressMax: number;
  /** True when this companion has taken the Creature Comfort training at least once. */
  readonly hasCreatureComfort: boolean;
}

/**
 * Absolute new Stress for one companion the rest moved. Never a delta, and no "previous" alongside
 * it: the save routes through `onCompanionStressChanged`, which snapshots each companion itself for
 * rollback, so a pre-rest value carried here would be written and never read.
 */
export interface RestCompanionChange {
  readonly id: number;
  readonly stressMarked: number;
}

export type RestMoveRoll =
  /** 1d4 + tier. */
  | { readonly kind: 'tierPool' }
  /** Instinct-many d6, take the highest. */
  | { readonly kind: 'focusRefresh' };

export interface RestMoveDefinition {
  readonly id: RestMoveId;
  readonly name: string;
  /** Rules text, shown under the name in the catalogue. */
  readonly text: string;
  readonly rests: readonly RestType[];
  /** True when "you can do this to an ally instead" applies. */
  readonly targetable: boolean;
  /** True for Prepare only: preparing with party members gives 2 Hope instead of 1. */
  readonly partyOption: boolean;
  readonly requires: RestMoveRequirement | null;
  readonly roll: RestMoveRoll | null;
}

/** One filled downtime slot. The same `moveId` may legitimately appear more than once. */
export interface RestSelection {
  /** Stable key for `@for` tracking and removal. Never reused within one modal session. */
  readonly key: string;
  readonly moveId: RestMoveId;
  readonly target: RestMoveTarget;
  readonly withParty: boolean;
}

/** Which gated moves this character may take. Mirrors the sheet's existing predicates. */
export interface RestMoveAccess {
  readonly warlockResources: boolean;
  readonly martialStances: boolean;
}

/**
 * Everything a rest can read, assembled once at submit time so `applyRestMoves` never touches a
 * signal, a service, or the DOM.
 *
 * Marked HP, Stress and Armor count DAMAGE -- clearing decreases them toward 0. Hope is the
 * opposite: it counts what you HAVE, and Prepare increases it.
 */
export interface RestCharacterState {
  readonly tier: number;
  readonly hitPointMarked: number;
  readonly stressMarked: number;
  readonly armorMarked: number;
  readonly hopeHeld: number;
  /** `hopeMax.modified` plus any companion-granted slots. */
  readonly hopeCap: number;
  readonly focusHeld: number;
  readonly focusMax: number;
  readonly favor: number;
  /** The character's Spellcast trait modifier; null when no subclass card names one. */
  readonly spellcastTrait: number | null;
  /** The trait's name, for the summary line. Null when no subclass names one. */
  readonly spellcastTraitName: string | null;
  readonly instinct: number;
  readonly wolfFormActive: boolean;
  /**
   * Every active companion on the sheet, in panel order. Empty for the overwhelming majority of
   * characters, which is what keeps every companion affordance off their rest entirely.
   */
  readonly companions: readonly RestCompanionState[];
  /** What is on every domain card the character holds, vaulted ones too. */
  readonly cards: readonly ActionSource[];
}

/** Absolute new values for every field a rest can move. Never deltas. */
export interface RestResourceChanges {
  readonly hitPointMarked: number;
  readonly stressMarked: number;
  readonly armorMarked: number;
  readonly hopeHeld: number;
  readonly focusHeld: number;
  readonly favor: number;
  readonly wolfFormActive: boolean;
}

export interface RestSummaryLine extends BreakSummaryLine {
  /**
   * The `RestSelection.key` this line came from. Null for what the rest does by itself, such as
   * ending Wolf Form or resetting a card.
   */
  readonly moveKey: string | null;
}

export interface RestOutcome {
  readonly restType: RestType;
  readonly nextState: RestCharacterState;
  readonly changes: RestResourceChanges;
  /**
   * The same fields as they stood before the rest. Kept so the save can send only what actually
   * moved: a partial update that restates untouched fields can be rejected wholesale by a
   * server-side gate on a resource this character doesn't have (transformations, for one).
   */
  readonly previous: RestResourceChanges;
  /**
   * Only the companions whose Stress actually moved. Each is its own `PUT /api/dh/companions/{id}`,
   * so an empty list means the rest touched no companion and issues no companion write at all.
   */
  readonly companionChanges: readonly RestCompanionChange[];
  /** The uses, effects and tokens that this rest resets on cards. */
  readonly cardUpdate: SheetUpdate;
  readonly summary: readonly RestSummaryLine[];
  /** Effects on cards that this rest doesn't end. */
  readonly stillActive: readonly string[];
  /** True when nothing moved, on the sheet, on a card or on any companion. Submit skips every write. */
  readonly unchanged: boolean;
}

/** What the host tells the modal about the save it asked for. */
export type RestApplyResult = { readonly status: 'saved' } | { readonly status: 'error' };

/** Every character gets two downtime moves per rest. */
export const BASE_REST_MOVES = 2;

/**
 * Ceiling on manually-added extra moves. Nothing in the rules caps this, but a stack of features
 * and items granting more than four extra moves is not a real character sheet, and an unbounded
 * stepper is a worse control than a bounded one.
 */
export const MAX_REST_MOVES = 6;
