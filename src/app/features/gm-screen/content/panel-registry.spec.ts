import { describe, expect, it } from 'vitest';
import { GmContentBlock, PANEL_CATEGORY_ORDER } from '../models/gm-panel.model';
import { STATIC_GM_PANELS } from './panel-registry';

/**
 * Every topic with the kind of each block and its number of rows (and columns). Written out rather than
 * derived from the registry: this is the guard that catches a content file silently dropping something.
 */
const EXPECTED: Readonly<Record<string, string>> = {
  'action-roll-results': 'callout:1 table:5x3',
  'roll-result-examples': 'keyValue:5',
  'success-with-fear': 'text:1 keyValue:5 callout:1',
  'difficulty': 'table:6x2 text:1',
  'range': 'keyValue:5',
  'advantage': 'table:2x3 list:2',
  'damage-thresholds': 'table:3x3 text:3 callout:1 keyValue:5',
  'conditions': 'keyValue:5',
  'traits': 'table:6x3 callout:1 keyValue:6',
  'hope-fear': 'text:1 list:4 text:1 list:6 callout:1',
  'stress': 'list:4',
  'attacks': 'keyValue:6',
  'teamwork-rolls': 'keyValue:4',
  'spotlight': 'text:1 list:4 callout:1 keyValue:3',
  'gm-moves-triggers': 'text:1 list:5 callout:1',
  'countdowns': 'text:1 keyValue:3 table:5x3 text:2 text:1 keyValue:3 text:2 keyValue:4 text:1 text:2 keyValue:3 text:2',
  'rests': 'table:4x2 table:5x2 text:1 keyValue:4 keyValue:1 keyValue:3 keyValue:1 table:4x2 keyValue:1',
  'environment-hazards': 'keyValue:3 text:1 list:5 text:1 table:4x2',
  'death-moves': 'callout:1 keyValue:3',
  'battle-guide': 'callout:1 text:1 table:6x2 text:1 table:6x2',
  'improvised-adversaries': 'table:4x5',
  'transformations': 'text:2 table:6x2',
  'martial-stances': 'text:3 text:1 list:4 table:16x3',
  'example-gm-moves': 'list:16',
  'gold': 'keyValue:3 table:12x2',
  'random-tables': 'text:1 table:12x5 text:1 table:12x5 text:1 table:12x5',
};

function sizeOf(block: GmContentBlock): string {
  switch (block.kind) {
    case 'text':
      return `text:${block.paragraphs.length}`;
    case 'list':
    case 'steps':
      return `${block.kind}:${block.items.length}`;
    case 'keyValue':
      return `keyValue:${block.entries.length}`;
    case 'table':
      return `table:${block.rows.length}x${block.headers.length}`;
    case 'callout':
      return 'callout:1';
  }
}

describe('STATIC_GM_PANELS', () => {
  it('contains every topic with every block', () => {
    const actual = Object.fromEntries(STATIC_GM_PANELS.map(({ id, body }) => [id, body.blocks.map(sizeOf).join(' ')]));

    expect(actual).toEqual(EXPECTED);
  });

  it('has unique ids', () => {
    const ids = STATIC_GM_PANELS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has unique default orders', () => {
    const orders = STATIC_GM_PANELS.map((p) => p.defaultOrder);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it('is sorted ascending by default order', () => {
    const orders = STATIC_GM_PANELS.map((p) => p.defaultOrder);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
  });

  it('files every panel under a known category', () => {
    for (const panel of STATIC_GM_PANELS) {
      expect(PANEL_CATEGORY_ORDER, panel.id).toContain(panel.category);
    }
  });

  it('has a non-empty title', () => {
    for (const panel of STATIC_GM_PANELS) {
      expect(panel.title.trim(), panel.id).not.toBe('');
    }
  });

  it('gives every table row the same width as its headers', () => {
    for (const panel of STATIC_GM_PANELS) {
      for (const block of panel.body.blocks) {
        if (block.kind !== 'table') continue;
        for (const row of block.rows) {
          expect(row.length, panel.id).toBe(block.headers.length);
        }
      }
    }
  });

  it('names only parts that exist, in order', () => {
    for (const { id, parts = [], body } of STATIC_GM_PANELS) {
      const blocks = parts.map(({ block }) => block);

      expect(blocks, id).toEqual([...new Set(blocks)].sort((a, b) => a - b));
      expect(blocks.every(block => block < body.blocks.length), id).toBe(true);
    }
  });

  it.each([
    ['Short rest', 'Short rest'],
    ['Long rest', 'Long rest'],
    ['Projects', 'Projects'],
    ['Skipping days', 'Skipping days'],
  ])('leads to "%s" in the rests', (label, start) => {
    const { parts, body } = STATIC_GM_PANELS.find(({ id }) => id === 'rests')!;
    const block = body.blocks[parts!.find(part => part.label === label)!.block];

    expect(block.kind === 'table' ? block.headers[0] : block.kind === 'keyValue' && block.entries[0].key).toBe(start);
  });

  it('puts the short and the long rest side by side, and nothing else', () => {
    const halves = STATIC_GM_PANELS.flatMap(({ id, body }) => body.blocks.flatMap((block, index) => (block.kind === 'table' && block.half ? `${id} ${index}` : [])));

    expect(halves).toEqual(['rests 0', 'rests 1']);
  });

  it('leaves it to the GM to advance countdowns after skipped days', () => {
    const blocks = STATIC_GM_PANELS.find(({ id }) => id === 'rests')!.body.blocks;

    expect(JSON.stringify(blocks.at(-1))).toContain('you can advance long-term countdowns');
  });
});
