import { describe, it, expect } from 'vitest';

import { previewCharacterSheet } from './starting-stats.utils';
import { CardData } from '../../../shared/components/daggerheart-card/daggerheart-card.model';

const card = (cardType: CardData['cardType'], metadata: Record<string, unknown> = {}): CardData =>
  ({ id: 1, name: cardType, description: '', cardType, metadata });

const add = (target: string, value: number) => ({ target, operation: 'ADD', value });
const granting = (target: string, value: number) => ({ features: [{ description: '', modifiers: [add(target, value)] }] });

type Selections = Parameters<typeof previewCharacterSheet>[0];

function preview(overrides: Partial<Selections> = {}) {
  return previewCharacterSheet({
    name: 'Aria',
    classCard: card('class', { startingEvasion: 10, startingHitPoints: 6 }),
    subclassCard: card('subclass'),
    ancestryCard: card('ancestry'),
    communityCard: card('community'),
    traits: { agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1 },
    primaryWeapon: null,
    secondaryWeapon: null,
    armor: null,
    experiences: [],
    domainCards: [],
    ...overrides,
  });
}

describe('previewCharacterSheet', () => {
  it('uses level and twice level as thresholds when unarmored', () => {
    const view = preview();
    expect([view.majorDamageThreshold.modified, view.severeDamageThreshold.modified]).toEqual([1, 2]);
  });

  it('adds level to armor thresholds', () => {
    const view = preview({ armor: card('armor', { baseScore: 3, baseMajorThreshold: 6, baseSevereThreshold: 13 }) });
    expect([view.majorDamageThreshold.modified, view.severeDamageThreshold.modified]).toEqual([7, 14]);
  });

  it('stacks armor, weapon and ancestry modifiers', () => {
    const view = preview({
      ancestryCard: card('ancestry', granting('EVASION', 1)),
      armor: card('armor', { modifiers: [add('EVASION', 1)] }),
      primaryWeapon: card('weapon', { modifiers: [add('EVASION', -1)] }),
      secondaryWeapon: card('weapon', { modifiers: [add('EVASION', 1)] }),
    });
    expect(view.evasion).toMatchObject({ base: 10, modified: 12 });
  });

  it('adds a shield bonus to Armor Score', () => {
    const view = preview({
      armor: card('armor', { baseScore: 3 }),
      secondaryWeapon: card('weapon', { modifiers: [add('ARMOR_SCORE', 1)] }),
    });
    expect(view.armorScore.modified).toBe(4);
  });

  it('applies subclass, ancestry and community modifiers', () => {
    const view = preview({
      subclassCard: card('subclass', granting('HIT_POINT_MAX', 1)),
      ancestryCard: card('ancestry', granting('STRESS_MAX', 1)),
      communityCard: card('community', granting('HIT_POINT_MAX', 1)),
    });
    expect([view.hitPointMax.modified, view.stressMax.modified]).toEqual([8, 7]);
  });

  it('adds Proficiency to thresholds for an ancestry with Shell', () => {
    const view = preview({ ancestryCard: card('ancestry', { features: [{ name: 'Shell', description: '' }] }) });
    expect([view.majorDamageThreshold.modified, view.severeDamageThreshold.modified]).toEqual([2, 3]);
  });
});
