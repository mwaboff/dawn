import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FlowHeader, HeaderClass, HeaderStat } from './flow-header';

@Component({
  imports: [FlowHeader],
  template: `
    <app-flow-header [name]="name()" [pronouns]="pronouns()" [classes]="classes()" [lineage]="lineage()"
      [note]="note()" [level]="level()" [stats]="stats()"><input id="projected" /></app-flow-header>
  `,
})
class TestHost {
  name = signal<string | undefined>(undefined);
  pronouns = signal<string | undefined>(undefined);
  classes = signal<HeaderClass[]>([]);
  lineage = signal('');
  note = signal<string | null>(null);
  level = signal<Pick<HeaderStat, 'value' | 'next'>>({ value: 1 });
  stats = signal<HeaderStat[]>([{ label: 'Evasion', value: null }]);
}

describe('FlowHeader', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('leaves the name to projected content until there is one', () => {
    expect(el().querySelector('h1')).toBeNull();
    expect(el().querySelector('.sheet-header__identity #projected')).toBeTruthy();

    host.name.set('Wren');
    host.pronouns.set('they/them');
    fixture.detectChanges();

    expect(text('h1')).toBe('Wren');
    expect(text('.sheet-pronouns')).toBe('they/them');
  });

  it('shows an empty shield for a number that is not known', () => {
    expect(el().querySelector('.shield--empty')).toBeTruthy();
    expect(el().querySelector('app-lock-icon')).toBeNull();
    expect(text('.shield__value')).toBe('Not known');
  });

  it('draws a lock, not an empty shield, for a number the player has no access to', () => {
    host.stats.set([{ label: 'Armor', value: null, locked: true }]);
    fixture.detectChanges();

    expect(el().querySelector('.shield--empty')).toBeNull();
    expect(el().querySelector('.shield__value--locked app-lock-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(text('.shield__value')).toBe('Not known');
  });

  it('writes a change as before and after, in words for screen readers', () => {
    host.level.set({ value: 2, next: 3 });
    host.stats.set([{ label: 'Evasion', value: 10, next: 11 }, { label: 'HP', value: 6, next: 6 }]);
    fixture.detectChanges();

    expect(text('.level-badge__value')).toBe('2→ becomes 3');
    expect(el().querySelector('.level-badge [aria-hidden="true"]')?.textContent).toBe('→');
    expect(Array.from(el().querySelectorAll('.shield__value')).map(v => v.textContent?.replace(/\s+/g, ' ').trim()))
      .toEqual(['10→ becomes 11', '6']);
  });

  it('lists every class, and the lineage and note only when given', () => {
    expect(el().querySelector('.sheet-class')).toBeNull();
    expect(el().querySelector('.flow-header__line')).toBeNull();

    host.classes.set([{ className: 'Ranger', subclassName: 'Beastbound' }, { className: 'Bard' }]);
    host.lineage.set('Clank, Highborne');
    host.note.set('Entering Tier 3');
    fixture.detectChanges();

    expect(text('.sheet-class')).toBe('Ranger · Beastbound / Bard');
    expect(Array.from(el().querySelectorAll('.flow-header__line')).map(l => l.textContent)).toEqual(['Clank, Highborne', 'Entering Tier 3']);
  });
});
