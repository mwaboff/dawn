import { CharacterSheetView } from '../../../../character-sheet/models/character-sheet-view.model';
import { PartySheet } from '../../party-sheets.service';

/** What a party card shows of a sheet. HP, Stress and armor are what is left; Hope is what is held. */
export interface PartyNumbers {
  readonly level: number;
  readonly hpLeft: number;
  readonly stressLeft: number;
  readonly armorLeft: number;
  readonly hope: number;
  readonly hopeMax: number;
  readonly evasion: number;
  /** Major and Severe. Null if the armor they come from is from a book the GM doesn't have. */
  readonly thresholds: string | null;
}

export function partyNumbers(sheet: PartySheet): PartyNumbers {
  const hopeMax = sheet.hopeMax.modified + sheet.companionHopeSlots;
  return {
    level: sheet.level,
    hpLeft: left(sheet.hitPointMax.modified, sheet.hitPointMarked),
    stressLeft: left(sheet.stressMax.modified, sheet.stressMarked),
    armorLeft: left(armorSlots(sheet), sheet.armorMarked),
    // A slot can be lost with its Hope still on the sheet.
    hope: Math.min(sheet.hopeMarked, hopeMax),
    hopeMax,
    evasion: sheet.evasion.modified,
    thresholds: sheet.armorRestricted
      ? null
      : `${sheet.majorDamageThreshold.modified} / ${sheet.severeDamageThreshold.modified}`,
  };
}

/** A restricted armor's score is withheld, so the sheet's own count stands in. */
export function armorSlots(sheet: CharacterSheetView): number {
  return sheet.armorRestricted ? sheet.armorMax : sheet.armorScore.modified;
}

export function hpLeftText(left: number): string {
  if (left === 0) return 'No HP left';
  return left === 1 ? 'Last HP' : `${left} left`;
}

/** A character who has marked their last Stress is Vulnerable until they clear one. */
export function stressLeftText(left: number): string {
  return left === 0 ? 'Vulnerable' : `${left} left`;
}

function left(max: number, marked: number): number {
  return Math.max(0, max - marked);
}
