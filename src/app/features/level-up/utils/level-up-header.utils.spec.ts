import { CharacterSheetView } from '../../character-sheet/models/character-sheet-view.model';
import { levelUpHeaderStats, lineageOf } from './level-up-header.utils';
import { LevelUpPreview } from './level-up-preview.utils';

const stat = (modified: number) => ({ base: modified, modified, hasModifier: false, modifierSources: [] });
const view = (evasion: number, overrides: Partial<CharacterSheetView> = {}) => ({
  evasion: stat(evasion), armorScore: stat(3), hitPointMax: stat(6), stressMax: stat(6), hopeMax: stat(6), proficiency: stat(2),
  armorRestricted: false, ancestryCards: [], communityCards: [], ...overrides,
}) as unknown as CharacterSheetView;
const preview = (before: CharacterSheetView, after: CharacterSheetView): LevelUpPreview =>
  ({ before, after, stats: [], traits: [], experiences: [] });

describe('levelUpHeaderStats', () => {
  it('pairs each shield with what it becomes', () => {
    const stats = levelUpHeaderStats(preview(view(10), view(11)));

    expect(stats.map(s => s.label)).toEqual(['Evasion', 'Armor', 'HP', 'Stress', 'Prof']);
    expect(stats[0]).toEqual({ label: 'Evasion', value: 10, next: 11 });
    expect(stats[1]).toEqual({ label: 'Armor', value: 3, next: 3 });
  });

  it('adds Hope only when it changes, since the sheet has no shield for it', () => {
    const stats = levelUpHeaderStats(preview(view(10), view(10, { hopeMax: stat(7) } as Partial<CharacterSheetView>)));

    expect(stats.at(-1)).toEqual({ label: 'Hope', value: 6, next: 7 });
  });

  it('does not invent a score for armor the player cannot see', () => {
    const hidden = view(10, { armorRestricted: true });

    expect(levelUpHeaderStats(preview(hidden, hidden))[1]).toEqual({ label: 'Armor', value: null, locked: true });
  });
});

describe('lineageOf', () => {
  it('joins ancestry and community, without locked cards', () => {
    const cards = view(10, {
      ancestryCards: [{ name: 'Clank' }], communityCards: [{ name: 'Highborne' }, { name: 'Content Not Available', restricted: true }],
    } as unknown as Partial<CharacterSheetView>);

    expect(lineageOf(cards)).toBe('Clank, Highborne');
  });
});
