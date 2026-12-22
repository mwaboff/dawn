import { pickPrompt } from '../../../shared/utils/flow-steps.utils';
import { TabId } from '../models/create-character.model';

/** What is missing on the steps the page draws itself, which have no step component to ask. */
export function cardStepPrompt(step: TabId, pickedDomainCards: number, neededDomainCards: number): string | null {
  switch (step) {
    case 'class':
    case 'subclass':
    case 'community':
      return `Choose a ${step} to continue.`;
    case 'domain-cards':
      return pickPrompt('Choose', pickedDomainCards, neededDomainCards, 'domain card');
    default:
      return null;
  }
}
