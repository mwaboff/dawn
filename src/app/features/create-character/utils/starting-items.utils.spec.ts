import { describe, it, expect } from 'vitest';

import {
  STARTING_POTIONS,
  areStartingItemsChosen,
  collectStartingItems,
  splitClassItems,
} from './starting-items.utils';

describe('splitClassItems', () => {
  it('splits a pair into two options', () => {
    expect(splitClassItems('A red hat or a blue scarf')).toEqual(['A red hat', 'A blue scarf']);
  });

  it('is not confused by commas or by words containing "or"', () => {
    expect(splitClassItems('A worn cord or a tiny, harmless orb')).toEqual(['A worn cord', 'A tiny, harmless orb']);
  });

  it('offers text that is not a pair as a single option', () => {
    expect(splitClassItems('A hat, a scarf or a glove or a boot')).toEqual(['A hat, a scarf or a glove or a boot']);
    expect(splitClassItems('A lucky coin.')).toEqual(['A lucky coin']);
  });

  it.each([
    'A lute, a flute, or a drum',
    'A lute, a flute or a drum',
    'A lute, flute or drum',
    'A lute or a flute, a drum',
  ])('does not split a longer list: %s', text => {
    expect(splitClassItems(text)).toEqual([text]);
  });

  it('splits a pair whose first item has a comma of its own', () => {
    expect(splitClassItems('A small, shiny bell or a whistle')).toEqual(['A small, shiny bell', 'A whistle']);
  });

  it('drops a leading "either"', () => {
    expect(splitClassItems('Either a red hat or a blue scarf')).toEqual(['A red hat', 'A blue scarf']);
  });

  it.each([undefined, null, '', '   '])('offers nothing for %j', text => {
    expect(splitClassItems(text)).toEqual([]);
  });
});

describe('areStartingItemsChosen', () => {
  const potion = STARTING_POTIONS[0];

  it('needs both a potion and a class item when the class offers two', () => {
    expect(areStartingItemsChosen(null, 'A', ['A', 'B'])).toBe(false);
    expect(areStartingItemsChosen(potion, null, ['A', 'B'])).toBe(false);
    expect(areStartingItemsChosen(potion, 'A', ['A', 'B'])).toBe(true);
  });

  it.each([[[]], [['A']]])('needs only a potion when the class offers %j', options => {
    expect(areStartingItemsChosen(potion, null, options)).toBe(true);
  });
});

describe('collectStartingItems', () => {
  it('lists the standard items followed by the choices', () => {
    expect(collectStartingItems(STARTING_POTIONS[1], 'A red hat').map(i => i.name)).toEqual([
      'Torch', '50 feet of rope', 'Basic supplies', 'Minor Stamina Potion', 'A red hat',
    ]);
  });

  it('leaves out choices that were not made', () => {
    expect(collectStartingItems(null, null).length).toBe(3);
  });
});
