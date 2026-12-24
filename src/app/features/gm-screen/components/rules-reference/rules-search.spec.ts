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

  // What a GM types at the table.
  it.each([
    ['climb', 'traits'],
    ['long rest', 'rests'],
    ['heal on short rest', 'rests'],
    ['interrupted rest', 'rests'],
    ['vulnerable', 'conditions'],
    ['restrained', 'conditions'],
    ['inn', 'gold'],
    ['horse price', 'gold'],
    ['falling damage', 'environment-hazards'],
    ['drown', 'environment-hazards'],
    ['dark', 'environment-hazards'],
    ['dying', 'death-moves'],
    ['crit', 'action-roll-results'],
    ['dc', 'difficulty'],
    ['how far is close', 'range'],
    ['out of stress', 'stress'],
    ['help another player', 'teamwork-rolls'],
    ['hiding', 'conditions'],
    ['group check', 'teamwork-rolls'],
    // No topic names a potion, so this one is a near match.
    ['healing potion', 'rests'],
    ['persuasion', 'traits'],
    ['deception', 'traits'],
    ['athletics', 'traits'],
    ['investigation', 'traits'],
    ['perception check', 'traits'],
    ['sneak past guard', 'traits'],
    ['break down door', 'traits'],
    ['lie to guard', 'traits'],
    ['survival', 'traits'],
    ['craft', 'rests'],
    ['full stress', 'stress'],
    ['knock out', 'death-moves'],
    ['food', 'gold'],
    ['countdown', 'countdowns'],
    ['progress countdown', 'countdowns'],
    ['consequence countdown', 'countdowns'],
    ['chase', 'countdowns'],
    ['loop', 'countdowns'],
    ['how much fear', 'hope-fear'],
    ['how much fear do i get', 'hope-fear'],
    ['how much fear on a long rest', 'rests'],
    ['when does a countdown tick', 'countdowns'],
    ['how many stress', 'stress'],
    ['saving throw', 'teamwork-rolls'],
    ['help a friend', 'teamwork-rolls'],
    ['0 hp', 'death-moves'],
    ['critical hit', 'action-roll-results'],
    ['who goes first', 'spotlight'],
    ['how hard should it be', 'difficulty'],
    ['intimidation', 'traits'],
    ['navigation', 'traits'],
    ['performance', 'traits'],
    ['analysis', 'traits'],
    ['comprehension', 'traits'],
    ['tinkering', 'traits'],
    ['acrobatics', 'traits'],
    ['arcana', 'traits'],
    ['history', 'traits'],
    ['lockpicking', 'traits'],
    ['prone', 'conditions'],
    ['clock', 'countdowns'],
    ['budget', 'battle-guide'],
    ['relentless', 'spotlight'],
    ['max hope', 'hope-fear'],
    ['max fear', 'hope-fear'],
  ])('answers "%s" with the topic %s first', (query, id) => {
    expect(ids(query)[0]).toBe(id);
  });

  it.each([
    ['how much fear on a long rest', 'rests', 'Fear you gain'],
    ['fear on short rest', 'rests', 'Fear you gain'],
    ['gm fear', 'hope-fear', 'A roll with Fear gives the GM 1 Fear. Unless a feature costs more, 1 Fear lets you:'],
    ['how far is close', 'range', 'Close'],
    ['death saving throw', 'death-moves', undefined],
    ['knock down', 'conditions', undefined],
    // A near match. Without the order by names, "Range" would come first.
    ['grapple adversary roll', 'attacks', 'Adversary attacks'],
  ])('answers "%s" with the topic %s, opened at the row %s', (query, id, row) => {
    const { topic, hits, startAt } = first(query);

    expect(topic.id).toBe(id);
    expect(startAt && (hits[0].label || hits[0].text)).toBe(row);
  });

  it('matches words from their start', () => {
    expect(ids('idden')).toEqual([]);
    expect(ids('hidd')).toContain('conditions');
  });

  it('shows the topics with the most words, marked as near, only if none has them all', () => {
    expect(first('agility zebra')).toMatchObject({ topic: { id: 'traits' }, isNear: true });
    expect(searchRules('hidden').some(({ isNear }) => isNear)).toBe(false);
    expect(ids('zebra')).toEqual([]);
  });

  it('keeps near matches to five, those that name the words first', () => {
    expect(ids('attack of opportunity').length).toBe(5);
    expect(ids('attack of opportunity')[0]).toBe('attacks');
    // "stress" is in many topics, and only one is named for it.
    expect(ids('zebra stress')[0]).toBe('stress');
  });

  it('does not take "down" alone for a question about traits', () => {
    expect(ids('down')[0]).not.toBe('traits');
  });

  it('waits with near matches for a last word of one or two letters', () => {
    expect(ids('loot t')).toEqual([]);
    expect(ids('loot the d')).toEqual([]);
    expect(ids('climb up')).toEqual(ids('climb'));
    expect(ids('tier 4')).toContain('improvised-adversaries');
  });

  it('counts a word in the name of a row for more than one in its text', () => {
    expect(labels('help another player')[0]).toBe('Help an Ally');
    expect(labels('group check')).toEqual(['Group Action Roll']);
    // "PC attacks" mentions an adversary, too.
    expect(labels('how does an adversary attack')).toEqual(['Adversary attacks']);
    expect(labels('success')[0]).toBe('Critical Success');
  });

  it('opens at the top if the only rows named for a word have names that the title has', () => {
    expect(first('heal on short rest').startAt).toBeUndefined();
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
