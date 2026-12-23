import { FeatureActionResponse } from '../../../../shared/models/feature-action-api.model';
import { ActionSheet, ActionSource } from '../../models/card-action.model';

export function countDomain(domain: string, cardDomains: readonly string[]): number {
  return cardDomains.filter(name => name.toLowerCase() === domain.toLowerCase()).length;
}

/** True when enough cards of the domain the action asks for are equipped. */
export function loadoutMet({ synergyGate }: FeatureActionResponse, sheet: ActionSheet): boolean {
  return !synergyGate || countDomain(synergyGate.domain, sheet.loadoutDomains) >= synergyGate.minCount;
}

/** What the loadout is missing for this feature, or null when nothing is. */
export function missingLoadoutText(source: ActionSource, sheet: ActionSheet): string | null {
  const gate = source.actions.find(action => !loadoutMet(action, sheet))?.synergyGate;
  if (!gate) return null;
  const equipped = countDomain(gate.domain, sheet.loadoutDomains);
  return `Needs ${gate.minCount} ${gate.domain} cards equipped. You have ${equipped}.`;
}
