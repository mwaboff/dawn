import { describe, expect, it } from 'vitest';

import { GM } from '../../../testing/journal-samples';
import { hideLines } from './hide-lines';
import { PageForm, PartForm, contentsOf } from './page-form';

/** Hides the marked lines of the middle one of three parts. */
function hide(marked: string, more: Partial<PartForm> = { id: 'x2' }) {
  const [start, end] = [marked.indexOf('|'), marked.lastIndexOf('|') - 1];
  const part = (key: string, text: string): PartForm => ({ key, id: key, heading: '', text });
  const form: PageForm = {
    kind: 'PERSON', title: 'Silas', summary: '',
    parts: [part('x1', 'Above'), { key: 'cut', heading: 'A debt', text: marked.replaceAll('|', ''), ...more }, part('x3', 'Below')],
  };
  const { form: cut, hiddenKey } = hideLines(form, 'cut', { start, end });
  return { hiddenKey, all: cut.parts, sent: contentsOf(cut).parts.slice(1, -1) };
}

describe('hideLines', () => {
  it('cuts them out of the middle, and leaves the readers of what follows to the server', () => {
    const { sent, all, hiddenKey } = hide('One\n\n|Two|\n\n  Three');

    expect(sent).toEqual([
      { id: 'x2', heading: 'A debt', text: 'One' },
      { heading: null, text: 'Two', audience: GM },
      { heading: null, text: '  Three', likePart: 'x2' },
    ]);
    expect(all[2].key).toBe(hiddenKey);
  });

  it.each([
    ['at the end', 'One\n|Two|', [['x2', 'One'], [undefined, 'Two']]],
    ['at the start, above what stays under its heading', '|One|\nTwo', [[undefined, 'One'], ['x2', 'Two']]],
  ])('makes two parts of lines %s', (_, marked, parts) => {
    expect(hide(marked).sent.map(({ id, text }) => [id, text])).toEqual(parts);
  });

  it('hides the part itself if nothing would be left of it', () => {
    const { sent, hiddenKey } = hide('|One\nTwo|\n');

    expect(sent).toEqual([{ id: 'x2', heading: 'A debt', text: 'One\nTwo\n', audience: GM }]);
    expect(hiddenKey).toBe('cut');
  });

  it.each<[string, Partial<PartForm>, object]>([
    ['was chosen just now', { id: 'x2', audience: { kind: 'SOME', userIds: [7] } }, { audience: { kind: 'SOME', userIds: [7] } }],
    ['was cut from another part', { likePart: 'x1' }, { likePart: 'x1' }],
    ['is new', {}, { audience: undefined }],
  ])('gives what follows the readers of a part that %s', (_, part, readers) => {
    expect(hide('One\n|Two|\nThree', part).sent[2]).toMatchObject(readers);
  });
});
