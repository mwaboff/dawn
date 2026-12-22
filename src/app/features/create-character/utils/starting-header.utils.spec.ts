import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';
import { HeaderSelections, startingHeaderClasses, startingHeaderStats } from './starting-header.utils';

const card = (name: string, metadata: Record<string, unknown> = {}): CardData =>
  ({ id: 1, name, description: '', cardType: 'class', metadata });
const RANGER = card('Ranger', { startingEvasion: 12, startingHitPoints: 6 });
const LEATHER = card('Leather', { baseScore: 3, modifiers: [{ target: 'EVASION', operation: 'ADD', value: -1 }] });

const values = (selections: Partial<HeaderSelections>) =>
  startingHeaderStats({ traits: null, armorSettled: false, ...selections }).map(s => [s.label, s.value]);

describe('startingHeaderStats', () => {
  it('leaves every slot empty before a class is chosen', () => {
    expect(values({})).toEqual([['Evasion', null], ['Armor', null], ['HP', null]]);
  });

  it('fills in what the class settles and leaves armor open', () => {
    expect(values({ classCard: RANGER })).toEqual([['Evasion', 12], ['Armor', null], ['HP', 6]]);
  });

  it('counts what chosen cards and gear add or take away', () => {
    const giant = card('Giant', { features: [{ modifiers: [{ target: 'HIT_POINT_MAX', operation: 'ADD', value: 1 }] }] });

    expect(values({ classCard: RANGER, ancestryCard: giant, armor: LEATHER }))
      .toEqual([['Evasion', 11], ['Armor', 3], ['HP', 7]]);
  });

  it('shows no armor as 0 once that step is done', () => {
    expect(values({ classCard: RANGER, armorSettled: true })[1]).toEqual(['Armor', 0]);
  });
});

describe('startingHeaderClasses', () => {
  it('is empty without a class, and names the subclass once there is one', () => {
    expect(startingHeaderClasses()).toEqual([]);
    expect(startingHeaderClasses(RANGER)).toEqual([{ className: 'Ranger', subclassName: undefined }]);
    expect(startingHeaderClasses(RANGER, card('Beastbound'))).toEqual([{ className: 'Ranger', subclassName: 'Beastbound' }]);
  });
});
