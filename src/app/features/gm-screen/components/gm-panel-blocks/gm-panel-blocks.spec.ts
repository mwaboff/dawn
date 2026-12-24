import { describe, it, expect, beforeEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GmPanelBlocks } from './gm-panel-blocks';
import { GmContentBlock } from '../../models/gm-panel.model';

describe('GmPanelBlocks', () => {
  let fixture: ComponentFixture<GmPanelBlocks>;
  let host: HTMLElement;

  function render(blocks: readonly GmContentBlock[]): void {
    fixture.componentRef.setInput('blocks', blocks);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [GmPanelBlocks] });
    fixture = TestBed.createComponent(GmPanelBlocks);
    host = fixture.nativeElement as HTMLElement;
  });

  it('renders one paragraph per text entry', () => {
    render([{ kind: 'text', paragraphs: ['One.', 'Two.'] }]);
    expect(Array.from(host.querySelectorAll('p')).map(p => p.textContent?.trim())).toEqual([
      'One.',
      'Two.',
    ]);
  });

  it('marks the blocks that go side by side, and only then makes room for two', () => {
    const table = { kind: 'table', headers: ['h'], rows: [['a']] } as const;
    render([{ kind: 'list', items: ['a'] }, table]);
    expect(host.classList.contains('has-halves')).toBe(false);

    render([{ kind: 'list', items: ['a'] }, { ...table, half: true }, { ...table, half: true }]);
    expect(host.classList.contains('has-halves')).toBe(true);
    expect(Array.from(host.querySelectorAll('.is-half'), block => block.getAttribute('data-block'))).toEqual(['1', '2']);
  });

  it('makes a heading of a short line without an end mark', () => {
    render([{ kind: 'text', paragraphs: ['Falling', 'It hurts.'] }]);
    expect(host.querySelector('h3')?.textContent).toBe('Falling');
    expect(host.querySelectorAll('p').length).toBe(1);
  });

  it.each<[GmContentBlock, string]>([
    [{ kind: 'text', paragraphs: ['a.', 'b.'] }, 'b.'],
    [{ kind: 'text', paragraphs: ['a', 'b'] }, 'b'],
    [{ kind: 'list', items: ['a', 'b'] }, 'b'],
    [{ kind: 'list', ordered: true, items: ['a', 'b'] }, 'b'],
    [{ kind: 'keyValue', entries: [{ key: 'a', value: '1' }, { key: 'b', value: '2' }] }, 'b2'],
    [{ kind: 'table', headers: ['h'], rows: [['a', '1'], ['b', '2']] }, 'b2'],
    [{ kind: 'steps', items: [{ label: 'a' }, { label: 'b' }] }, 'b'],
  ])('points out one row that can take the focus: %o', (block, text) => {
    fixture.componentRef.setInput('highlight', { block: 1, row: 1 });
    render([block, block]);
    const found = host.querySelectorAll<HTMLElement>('.is-found');

    expect(Array.from(found, row => row.textContent?.trim())).toEqual([text]);
    expect(host.querySelector('[data-block="1"] .is-found')).toBe(found[0]);
    expect(found[0].tabIndex).toBe(-1);
  });

  it('renders an unordered list by default and an ordered list when asked', () => {
    render([{ kind: 'list', items: ['a'] }]);
    expect(host.querySelector('ul.gm-panel__list')).not.toBeNull();

    render([{ kind: 'list', ordered: true, items: ['a'] }]);
    expect(host.querySelector('ol.gm-panel__list')).not.toBeNull();
  });

  it('renders key/value entries as a definition list', () => {
    render([{ kind: 'keyValue', entries: [{ key: 'Melee', value: 'Very close' }] }]);
    expect(host.querySelector('.gm-panel__kv-key')?.textContent?.trim()).toBe('Melee');
    expect(host.querySelector('.gm-panel__kv-value')?.textContent?.trim()).toBe('Very close');
  });

  it('renders table headers and rows, and marks dense tables', () => {
    render([
      { kind: 'table', headers: ['Roll', 'Result'], rows: [['1', 'Minor'], ['2', 'Major']] },
    ]);
    expect(host.querySelectorAll('thead th').length).toBe(2);
    expect(Array.from(host.querySelectorAll('tbody th'), th => th.textContent)).toEqual(['1', '2']);
    expect(host.querySelectorAll('tbody tr').length).toBe(2);
    expect(host.querySelector('.gm-panel__table--dense')).toBeNull();

    render([{ kind: 'table', headers: ['Roll'], rows: [['1']], dense: true }]);
    expect(host.querySelector('.gm-panel__table--dense')).not.toBeNull();
  });

  it('renders steps with an optional detail', () => {
    render([{ kind: 'steps', items: [{ label: 'Roll', detail: 'd20' }, { label: 'React' }] }]);
    expect(host.querySelectorAll('.gm-panel__step-label').length).toBe(2);
    expect(host.querySelectorAll('.gm-panel__step-detail').length).toBe(1);
  });

  it('applies the tone modifier to callouts', () => {
    render([{ kind: 'callout', tone: 'fear', text: 'Gain a Fear' }]);
    const callout = host.querySelector('.gm-panel__callout')!;
    expect(callout.classList.contains('gm-panel__callout--fear')).toBe(true);
    expect(callout.classList.contains('gm-panel__callout--hope')).toBe(false);
    expect(callout.textContent?.trim()).toBe('Gain a Fear');
  });

  it('renders nothing for an empty block list', () => {
    render([]);
    expect(host.textContent?.trim()).toBe('');
  });
});
