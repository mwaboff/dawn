import { CharacterSheetView } from '../../character-sheet/models/character-sheet-view.model';
import { LevelUpPreview } from './level-up-preview.utils';
import { boostedNames, reviewChanges } from './review-changes.utils';

function preview(overrides: Partial<LevelUpPreview> = {}): LevelUpPreview {
  return { before: {} as CharacterSheetView, after: {} as CharacterSheetView, stats: [], traits: [], experiences: [], ...overrides };
}

describe('reviewChanges', () => {
  it('writes stats plainly, and traits and Experiences with a sign', () => {
    expect(reviewChanges(preview({
      stats: [{ label: 'Severe Threshold', before: 8, after: 10 }],
      traits: [{ label: 'Presence', before: -1, after: 0 }],
      experiences: [{ label: 'Sailor', before: 2, after: 3 }],
    }))).toEqual([
      { label: 'Severe Threshold', before: '8', after: '10' },
      { label: 'Presence', before: '-1', after: '+0' },
      { label: 'Sailor', before: '+2', after: '+3' },
    ]);
  });

  it('keeps a new Experience apart from one that changed', () => {
    expect(reviewChanges(preview({ experiences: [{ label: 'Stagecraft', before: null, after: 3 }] })))
      .toEqual([{ label: 'Stagecraft', before: null, after: '+3' }]);
  });

  it('includes a larger Combo Die, starting from the size an unset one has', () => {
    const after = { comboDie: 'D6' } as CharacterSheetView;
    expect(reviewChanges(preview({ after }))).toEqual([{ label: 'Combo Die', before: 'd4', after: 'd6' }]);
  });
});

describe('boostedNames', () => {
  const EXPERIENCES = [{ id: 5, description: 'Sailor' }, { id: 6, description: 'Scholar' }];

  it('names the traits', () => {
    expect(boostedNames({ type: 'BOOST_TRAITS', traits: ['AGILITY', 'STRENGTH'] }, EXPERIENCES, '')).toEqual(['Agility', 'Strength']);
  });

  it('names the Experiences, with the one gained now last', () => {
    expect(boostedNames({ type: 'BOOST_EXPERIENCES', experienceIds: [6], boostNewExperience: true }, EXPERIENCES, ' Stagecraft '))
      .toEqual(['Scholar', 'Stagecraft']);
  });
});
