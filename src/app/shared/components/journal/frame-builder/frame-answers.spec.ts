import { describe, expect, it } from 'vitest';

import { toNewPage } from '../page-editor/page-form';
import { FrameAnswers, newFrame, switchReaders, withAnswers } from './frame-answers';
import { FRAME_PARTS, FRAME_STEPS } from './frame-steps';

const NOTHING: FrameAnswers = newFrame('').answers!;
const partsOf = (answers: Partial<FrameAnswers>) => withAnswers({ ...NOTHING, ...answers }).parts;

describe('frame answers', () => {
  it('make a page without parts if nothing was answered', () => {
    expect(toNewPage(newFrame('The Salt Road'))).toMatchObject({ kind: 'FRAME', title: 'The Salt Road', parts: [] });
  });

  it('become parts in the order of the page, without those left empty', () => {
    const parts = partsOf({ texts: { untold: 'It is a trap', about: ' A road of salt ', rules: '  \n ' } });

    expect(parts.map(({ heading, text }) => [heading, text])).toEqual([
      ['What it is about', 'A road of salt'],
      ['What they aren’t told', 'It is a trap'],
    ]);
  });

  it('hide how it begins and what is kept from the players, and let the rest follow the page', () => {
    const texts = Object.fromEntries(FRAME_PARTS.map(({ id }) => [id, 'Words']));
    const hidden = partsOf({ texts }).filter(({ audience }) => audience?.kind !== 'ALL');

    expect(hidden.map(({ key, audience }) => [key, audience])).toEqual([['scene', { kind: 'GM' }], ['untold', { kind: 'GM' }]]);
  });

  it('are for the others once the GM says so, and back', () => {
    const hiddenIn = (answers: FrameAnswers) => withAnswers(answers).parts.map(({ audience }) => audience?.kind);
    const begun = { ...NOTHING, texts: { about: 'Salt', scene: 'A knock' } };
    const switched = switchReaders(switchReaders(begun, 'about'), 'scene');

    expect(hiddenIn(switched)).toEqual(['GM', 'ALL']);
    expect(hiddenIn(switchReaders(switchReaders(switched, 'about'), 'scene'))).toEqual(['ALL', 'GM']);
  });

  it('put the chosen words before the own ones, in the order they are offered', () => {
    expect(partsOf({ choices: { feel: ['Wild', 'Cozy'] }, texts: { feel: 'Rain on tin' } })[0].text).toBe('Cozy, Wild\n\nRain on tin');
    expect(partsOf({ choices: { feel: ['Wild'] } })[0].text).toBe('Wild');
  });

  it('make one list of the questions, with each own line as one', () => {
    const [offered] = FRAME_STEPS[5].choices!.texts;

    expect(partsOf({ choices: { questions: [offered] }, texts: { questions: 'Who is late?\n\n- Who is first?' } })[0].text)
      .toBe(`- ${offered}\n- Who is late?\n- Who is first?`);
  });

  it('have a question for every part', () => {
    expect(FRAME_STEPS.flatMap(({ fields }) => fields.map(({ part }) => part))).toEqual(FRAME_PARTS.map(({ id }) => id));
  });
});
