import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { STATIC_GM_PANELS } from '../../content/panel-registry';
import { PinnedRules } from './pinned-rules.service';

const KEY = 'oh-sheet:pinned-rules';
const DEFAULTS = ['traits', 'rests', 'conditions', 'difficulty'];
const topic = (id: string) => STATIC_GM_PANELS.find(panel => panel.id === id)!;

describe('PinnedRules', () => {
  const visit = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(PinnedRules);
  };
  const ids = (pins: PinnedRules) => pins.topics().map(({ id }) => id);

  beforeEach(() => localStorage.clear());

  it('starts with traits, rests, conditions and difficulties', () => {
    expect(ids(visit())).toEqual(DEFAULTS);
  });

  it('adds a new pin at the end and remembers it', () => {
    visit().toggle(topic('range'));

    expect(ids(visit())).toEqual([...DEFAULTS, 'range']);
  });

  it('remembers that all pins were removed', () => {
    const pins = visit();
    for (const id of DEFAULTS) pins.toggle(topic(id));

    expect(ids(visit())).toEqual([]);
  });

  it('keeps a pin that was set in another browser tab', () => {
    const here = visit();
    const there = visit();
    there.toggle(topic('range'));
    here.toggle(topic('stress'));

    expect(ids(here)).toEqual([...DEFAULTS, 'range', 'stress']);
  });

  it('pins what the GM sees as not pinned, even if another browser tab did so already', () => {
    const here = visit();
    visit().toggle(topic('range'));
    here.toggle(topic('range'));

    expect(ids(here)).toEqual([...DEFAULTS, 'range']);
  });

  it('leaves out topics that no longer exist', () => {
    localStorage.setItem(KEY, '["gone","range","range"]');

    expect(ids(visit())).toEqual(['range']);
  });

  it.each(['nonsense', '{"a":1}', '["traits",3]', '["gone"]'])('falls back to the defaults if nothing usable is saved: %s', value => {
    localStorage.setItem(KEY, value);

    expect(ids(visit())).toEqual(DEFAULTS);
  });

  it('removes the saved layout of the old board', () => {
    const old = ['gm-screen-order', 'gm-screen-collapsed', 'gm-screen-campaign-order', 'gm-screen-campaign-collapsed'];
    for (const key of old) localStorage.setItem(`oh-sheet:${key}`, '["a"]');
    visit();

    expect(localStorage.length).toBe(0);
  });
});
