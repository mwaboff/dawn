import { describe, expect, it } from 'vitest';
import { FeatureActionResponse } from '../../../../shared/models/feature-action-api.model';
import { BreakKind } from '../../models/card-action.model';
import { takeBreak, vaultUpdate } from './action-breaks.utils';
import { action, gain, saved, source, spend } from './testing/action-fixtures';

const entry = (values: object, actionId = 41) => ({ cardId: 7, actionId, ...values });

describe('vaultUpdate', () => {
  it('switches effects off, keeping spent uses and tokens', () => {
    const toggle = action([spend('HOPE')], { actionType: 'TOGGLE', usesMax: 1 });
    const card = source(toggle, { states: [saved({ used: 1, active: true })], tokens: 2 });

    expect(vaultUpdate([card])).toEqual({ featureActionStates: [entry({ active: false })] });
  });

  it('changes nothing when no effect is on', () => {
    expect(vaultUpdate([source(action([spend('HOPE')]), { tokens: 2 })])).toEqual({});
  });
});

describe('takeBreak', () => {
  const kinds: BreakKind[] = ['short', 'long', 'session'];
  const changedBy = (card: ReturnType<typeof source>) => kinds.filter(kind => takeBreak(kind, [card]).summary.length > 0);

  it.each([
    { resetCadence: 'ANY_REST' as const, kinds: ['short', 'long'] },
    { resetCadence: 'SHORT_REST' as const, kinds: ['short', 'long'] },
    { resetCadence: 'LONG_REST' as const, kinds: ['long'] },
    { resetCadence: 'SESSION' as const, kinds: ['session'] },
    { resetCadence: 'PERMANENT' as const, kinds: [] },
  ])('refreshes $resetCadence uses on $kinds', ({ resetCadence, kinds: expected }) => {
    const limited = action([], { usesMax: 1, resetCadence });

    expect(changedBy(source(limited, { states: [saved({ used: 1 })] }))).toEqual(expected);
  });

  it.each([
    { endsOn: 'ANY_REST' as const, kinds: ['short', 'long'] },
    { endsOn: 'LONG_REST' as const, kinds: ['long'] },
    { endsOn: 'SESSION' as const, kinds: ['session'] },
    { endsOn: undefined, kinds: [] },
  ])('ends an effect that lasts until $endsOn on $kinds', ({ endsOn, kinds: expected }) => {
    const toggle = action([], { actionType: 'TOGGLE', endsOn });

    expect(changedBy(source(toggle, { states: [saved({ active: true })] }))).toEqual(expected);
  });

  it('reports everything one card loses and gets back', () => {
    const toggle = action(
      [gain('TOKEN', 3), spend('HOPE')],
      { actionType: 'TOGGLE', usesMax: 1, resetCadence: 'LONG_REST', endsOn: 'ANY_REST' },
    );
    const card = source(toggle, { states: [saved({ used: 1, active: true })], tokens: 3 });

    expect(takeBreak('long', [card])).toEqual({
      update: {
        featureActionStates: [entry({ used: 0, active: false })],
        cardTokens: [{ cardId: 7, tokens: 0 }],
      },
      summary: [{ title: 'Lantern Wall', detail: 'effect ends, loses 3 tokens, can be used again' }],
      stillActive: [],
    });
  });

  it('ends an effect without sending back more uses than an edited card now allows', () => {
    const toggle = action([], { actionType: 'TOGGLE', usesMax: 1, resetCadence: 'LONG_REST', endsOn: 'ANY_REST' });
    const card = source(toggle, { states: [saved({ used: 3, active: true })] });

    expect(takeBreak('short', [card]).update).toEqual({ featureActionStates: [entry({ active: false })] });
  });

  it('ignores state that an edited card no longer has', () => {
    const plain = action([spend('HOPE')], { resetCadence: 'ANY_REST', endsOn: 'ANY_REST' });
    const card = source(plain, { states: [saved({ used: 1, active: true })] });

    expect(takeBreak('short', [card])).toEqual({ update: {}, summary: [], stillActive: [] });
  });

  it('keeps tokens when only another action on the card ends', () => {
    const actions: FeatureActionResponse[] = [
      action([gain('TOKEN')]),
      action([spend('HOPE')], { id: 42, actionType: 'TOGGLE', endsOn: 'ANY_REST' }),
    ];

    const { update } = takeBreak('short', [source(actions, { tokens: 2, states: [saved({ active: true }, 42)] })]);

    expect(update).toEqual({ featureActionStates: [entry({ active: false }, 42)] });
  });

  it('lists the effects it leaves on', () => {
    const toggle = action([], { actionType: 'TOGGLE', endsOn: 'LONG_REST' });
    const card = source(toggle, { states: [saved({ active: true })] });

    expect(takeBreak('short', [card])).toEqual({ update: {}, summary: [], stillActive: ['Lantern Wall'] });
  });
});
