import { describe, expect, it } from 'vitest';

import { STATIC_GM_PANELS } from '../../content/panel-registry';
import { markWords, searchRules, searchWords } from './rules-search';

const ids = (query: string) => searchRules(query).map(({ topic }) => topic.id);
const first = (query: string) => searchRules(query)[0];
const labels = (query: string) => first(query).hits.map(({ label }) => label);

describe('searchRules', () => {
  it.each([
    ['group roll', 'teamwork-rolls'],
    ['roll group', 'teamwork-rolls'],
    ['hidden', 'conditions'],
    ['long rest', 'rests'],
    ['rests', 'rests'],
    ['stress', 'stress'],
    ['hope and fear', 'hope-fear'],
    ['interrupted', 'rests'],
    ['three short rests', 'rests'],
    ['time skip', 'rests'],
    ['skipping days', 'rests'],
    ['projects', 'rests'],
    ['perception', 'traits'],
    ['pick lock', 'traits'],
    ['sprint', 'traits'],
    ['climb', 'traits'],
    ['nat 20', 'attacks'],
    ['3 or higher', 'environment-hazards'],
    ['1d20+5 direct', 'environment-hazards'],
    ['flat +2', 'battle-guide'],
    ['STEALTH', 'conditions'],
  ])('puts the right topic first for "%s"', (query, id) => {
    expect(ids(query)[0]).toBe(id);
  });

  it.each([
    ['per long rest', 'rests'],
    ['once per session', 'rests'],
    ['swap cards', 'rests'],
    ['insight', 'traits'],
    ['lockpick', 'traits'],
    ['sneak', 'traits'],
    ['track', 'traits'],
    ['intimidate', 'traits'],
    ['natural 20', 'attacks'],
    ['natural 20', 'damage-thresholds'],
    ['starting fear', 'hope-fear'],
    ['for each PC', 'hope-fear'],
    ['completes a long rest', 'death-moves'],
    ['split', 'example-gm-moves'],
    ['capture', 'example-gm-moves'],
    ['collateral', 'example-gm-moves'],
    ['reveal', 'example-gm-moves'],
    ['threat', 'example-gm-moves'],
    ['off-screen', 'example-gm-moves'],
    ['sprint', 'spotlight'],
    ['out of sight', 'conditions'],
  ])('finds "%s" in the topic %s', (query, id) => {
    expect(ids(query)).toContain(id);
  });

  it('finds every topic by its title', () => {
    for (const { id, title } of STATIC_GM_PANELS) expect(ids(title)[0], title).toBe(id);
  });

  it('finds every table row by its words', () => {
    for (const { id, body } of STATIC_GM_PANELS) {
      for (const block of body.blocks) {
        if (block.kind !== 'table') continue;
        for (const row of block.rows) expect(ids(row.join(' ')), row.join(' ')).toContain(id);
      }
    }
  });

  it('needs every word, and matches words from their start', () => {
    expect(ids('agility zebra')).toEqual([]);
    expect(ids('idden')).toEqual([]);
    expect(ids('hidd')).toContain('conditions');
  });

  it('finds nothing without a word', () => {
    expect(searchRules('  ')).toEqual([]);
  });

  it('takes the quotes and dashes of a keyboard for the ones in the text', () => {
    expect(ids('can\'t move')).toEqual(ids('can’t move'));
    expect(ids('-1')).toEqual(ids('−1'));
    expect(ids('-1')[0]).toBe('battle-guide');
  });

  it('names the matching row, and says where to open the topic', () => {
    const { hits, startAt } = first('hidden');

    expect(hits[0].label).toBe('Hidden');
    expect(startAt).toEqual({ block: 0, row: 0 });
  });

  it('opens a topic from its top if the title matches', () => {
    expect(first('stress').hits.length).toBeGreaterThan(0);
    expect(first('stress').startAt).toBeUndefined();
  });

  it('needs a row only for the words that the title lacks', () => {
    expect(labels('long rest prepare')).toEqual(['Prepare', 'Prepare']);
  });

  it('opens the group roll for "nominate"', () => {
    expect(labels('nominate')).toEqual(['Group Action Roll']);
  });

  it('puts the closest row first', () => {
    expect(labels('projects')[0]).toBe('Projects');
    expect(labels('tier 4 difficulty')[0]).toBe('Difficulty');
  });
});

describe('markWords', () => {
  const marked = (text: string, query: string) => markWords(text, searchWords(query)).map(({ text, isMatch }) => (isMatch ? `[${text}]` : text)).join('');

  it('marks the words where they start, and keeps the text', () => {
    expect(marked('Help, Group & Reaction Rolls', 'group rolls')).toBe('Help, [Group] & Reaction [Roll]s');
    expect(marked('They can’t scroll', "can't roll")).toBe('They [can’t] scroll');
  });
});
