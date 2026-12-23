import { amountWarning, bonusWarning } from './amount-warnings.utils';

describe('amountWarning', () => {
  it.each([
    ['half your Agility', 'half'],
    ['a number of dice equal to twice your Spellcast trait', 'twice'],
    ['1/2 of the Stress marked', '1/2'],
    ['Half the Hope spent', 'Half'],
  ])('says what the sheet leaves out of "%s"', (text, part) => {
    expect(amountWarning(text)).toBe(`The sheet can't work out "${part}", so it goes by the full number.`);
  });

  it.each(['equal to your Agility', 'any number', 'up to 3', '1d4', 'half of what the lantern holds', ''])(
    'has nothing to say about "%s"',
    text => expect(amountWarning(text)).toBeNull(),
  );
});

describe('bonusWarning', () => {
  it.each(['2 for each token spent', 'double the tokens', 'x2 tokens'])('warns that "%s" adds nothing', text => {
    expect(bonusWarning(text)).toContain('The sheet adds nothing for this.');
  });

  it.each(['2 x the tokens spent', '3x the tokens spent', ''])('has nothing to say about "%s"', text => {
    expect(bonusWarning(text)).toBeNull();
  });
});
