import { describe, expect, it } from 'vitest';
import { CharacterSheetResponse } from '../../../create-character/models/character-sheet-api.model';
import { shownValues, tokensUpdate, tracksTokens, usesUpdate } from './action-state.utils';
import { action, gain, saved, source, spend } from './testing/action-fixtures';

describe('usesUpdate', () => {
  const limited = action([], { usesMax: 2 });

  it.each([{ used: 1, sent: 1 }, { used: 5, sent: 2 }])('sets $used uses as $sent of 2', ({ used, sent }) => {
    expect(usesUpdate(limited, source(limited), used))
      .toEqual({ featureActionStates: [{ cardId: 7, actionId: 41, used: sent }] });
  });
});

describe('tracksTokens', () => {
  it.each([
    { name: 'places tokens', step: gain('TOKEN', 2), tokens: 0, tracked: true },
    { name: 'starts a countdown', step: gain('COUNTDOWN_TICK', 8), tokens: 0, tracked: true },
    { name: 'already holds tokens', step: spend('HOPE'), tokens: 2, tracked: true },
    { name: 'has nothing to do with tokens', step: spend('HOPE'), tokens: 0, tracked: false },
  ])('is $tracked for a card that $name', ({ step, tokens, tracked }) => {
    expect(tracksTokens(source(action([step]), { tokens }))).toBe(tracked);
  });
});

describe('tokensUpdate', () => {
  it.each([{ tokens: 4, sent: 4 }, { tokens: -1, sent: 0 }, { tokens: 120, sent: 99 }])(
    'sends $tokens as $sent',
    ({ tokens, sent }) => {
      expect(tokensUpdate(source([]), tokens)).toEqual({ cardTokens: [{ cardId: 7, tokens: sent }] });
    },
  );
});

describe('shownValues', () => {
  const raw = {
    id: 1,
    hopeMarked: 4,
    featureActionStates: [saved({ used: 1, active: true }), saved({ used: 1 }, 42)],
    cardTokens: [{ cardId: 7, tokens: 3 }, { cardId: 8, tokens: 1 }],
  } as CharacterSheetResponse;

  it('replaces the listed entries and keeps the rest', () => {
    const shown = shownValues(raw, {
      hopeMarked: 3,
      featureActionStates: [{ cardId: 7, actionId: 41, active: false }],
      cardTokens: [{ cardId: 7, tokens: 0 }],
    });

    expect(shown).toEqual({
      hopeMarked: 3,
      featureActionStates: [saved({ used: 1 }, 42), saved({ used: 1, active: false })],
      cardTokens: [{ cardId: 8, tokens: 1 }, { cardId: 7, tokens: 0 }],
    });
  });

  it('adds the first entries of a sheet that has none', () => {
    const shown = shownValues({ id: 1 } as CharacterSheetResponse, {
      featureActionStates: [{ cardId: 7, actionId: 41, used: 1 }],
      cardTokens: [{ cardId: 7, tokens: 2 }],
    });

    expect(shown).toEqual({
      featureActionStates: [saved({ used: 1 })],
      cardTokens: [{ cardId: 7, tokens: 2 }],
    });
  });

  it('leaves out what the update does not change', () => {
    expect(shownValues(raw, { stressMarked: 2 })).toEqual({ stressMarked: 2 });
  });
});
