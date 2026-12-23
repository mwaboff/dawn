import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { NEVER, Observable, defer, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { AdversaryService } from '../../services/adversary.service';
import { AdversaryData } from '../adversary-card/adversary-card.model';
import { Bestiary } from './bestiary';
import { BestiaryPick } from './bestiary.model';

const ADVERSARIES: AdversaryData[] = [
  { id: 1, name: 'Dire Wolf', tier: 1, adversaryType: 'SKULK', difficulty: 12, hitPointMax: 4, stressMax: 3, majorThreshold: 5, severeThreshold: 9, attackModifier: 2, attackRange: 'MELEE', damage: { notation: '1d6+2 phy', damageType: 'PHYSICAL' }, description: 'A very big wolf.' },
  { id: 2, name: 'Wolf Lord', tier: 2, adversaryType: 'LEADER', difficulty: 15, hitPointMax: 6, stressMax: 5, majorThreshold: 8, severeThreshold: 16, attackModifier: -1, attackRange: 'FAR' },
  { id: 3, name: 'Bandit', tier: 1, adversaryType: 'MINION', difficulty: 10, hitPointMax: 1, stressMax: 1, majorThreshold: 0, severeThreshold: 0, attackRange: 'MELEE' },
];

@Component({
  imports: [Bestiary],
  template: `<app-bestiary [partySize]="4" [inFight]="inFight()" [pointsLeft]="pointsLeft()" (picked)="onPicked($event)" (previewed)="preview = $event" />`,
})
class TestHost {
  readonly picks = signal<BestiaryPick[]>([]);
  readonly budget = signal<number | undefined>(undefined);
  /** False stands for a fight that never took the adversary. */
  accepts = true;
  preview: BestiaryPick | null = null;

  readonly inFight = computed(() => {
    const counts = new Map<number, number>();
    for (const { adversary, count } of this.picks()) counts.set(adversary.id, (counts.get(adversary.id) ?? 0) + count);
    return counts;
  });
  readonly pointsLeft = computed(() => {
    const budget = this.budget();
    return budget === undefined ? undefined : this.picks().reduce((left, { points }) => left - points, budget);
  });

  onPicked(pick: BestiaryPick): void {
    if (this.accepts) this.picks.update(picks => [...picks, pick]);
  }
}

describe('Bestiary', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;
  let element: HTMLElement;
  let loaded: () => Observable<AdversaryData[]>;
  const user = signal<{ id: number } | null>({ id: 1 });
  const announce = vi.fn();

  const all = <T extends HTMLElement>(selector: string) => Array.from(element.querySelectorAll<T>(selector));
  const names = () => all('.row__name').map(name => name.textContent);
  const row = (name: string) => all('app-bestiary-row').find(item => item.querySelector('.row__name')!.textContent === name)!;
  const nameOf = (name: string) => row(name).querySelector<HTMLElement>('.row__name')!;
  const addOf = (name: string) => row(name).querySelector<HTMLElement>('.row__add')!;
  const button = (text: string) => all('button').find(item => item.textContent!.trim().startsWith(text))!;
  const summary = () => element.querySelector('[role=status]')!.textContent;
  const searchBox = () => element.querySelector<HTMLInputElement>('input[type=search]')!;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function click(target: HTMLElement): Promise<void> {
    target.click();
    await settle();
  }

  function type(text: string): void {
    searchBox().value = text;
    searchBox().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  async function search(text: string): Promise<void> {
    type(text);
    vi.advanceTimersByTime(150);
    await settle();
  }

  async function press(key: string, target = document.activeElement!): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    await settle();
    return event;
  }

  async function create(adversaries: () => Observable<AdversaryData[]> = () => of(ADVERSARIES)): Promise<void> {
    loaded = adversaries;
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.detectChanges();
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    announce.mockClear();
    user.set({ id: 1 });
    TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        { provide: AdversaryService, useValue: { getAllAdversaries: () => defer(() => loaded()) } },
        { provide: AuthService, useValue: { user } },
        { provide: LiveAnnouncer, useValue: { announce } },
      ],
    });
  });

  afterEach(() => {
    element.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('rows', () => {
    beforeEach(() => create());

    it('shows what a GM chooses by', () => {
      const text = row('Dire Wolf').textContent!.replace(/\s+/g, ' ');
      for (const fact of ['Skulk, tier 1, 2 points', 'Difficulty 12', 'HP 4', 'Stress 3', 'Thresholds 5 / 9', '+2 Melee, 1d6+2 phy']) {
        expect(text).toContain(fact);
      }
      expect(row('Wolf Lord').textContent).toContain('-1 Far');
    });

    it('offers Minions as a group, defeated by any hit', () => {
      expect(row('Bandit').textContent).toContain('Any hit');
      expect(addOf('Bandit').textContent!.trim()).toBe('Add 4');
    });

    it('reads the facts together with the name', () => {
      const text = nameOf('Dire Wolf').getAttribute('aria-describedby')!.split(' ')
        .map(id => document.getElementById(id)!.textContent!.replace(/\s+/g, ' ')).join(' ');
      expect(text).toContain('Skulk, tier 1, 2 points');
      expect(text).toContain('Difficulty 12 HP 4 Stress 3 Thresholds 5 / 9');
    });

    it('sorts by a column, highest first', async () => {
      expect(names()).toEqual(['Bandit', 'Dire Wolf', 'Wolf Lord']);
      await click(button('Difficulty'));
      expect(names()).toEqual(['Wolf Lord', 'Dire Wolf', 'Bandit']);
      expect(button('Difficulty').getAttribute('aria-pressed')).toBe('true');
    });

    it('opens one stat block at a time', async () => {
      await click(nameOf('Dire Wolf'));
      expect(row('Dire Wolf').textContent).toContain('A very big wolf.');
      expect(nameOf('Dire Wolf').getAttribute('aria-expanded')).toBe('true');

      await click(nameOf('Bandit'));
      expect(all('app-adversary-card')).toHaveLength(1);
      await click(nameOf('Bandit'));
      expect(all('app-adversary-card')).toHaveLength(0);
    });
  });

  describe('adding', () => {
    beforeEach(() => create());

    it('passes on the adversary, how many and what they cost', async () => {
      await click(addOf('Bandit'));
      expect(host.picks()).toMatchObject([{ adversary: { name: 'Bandit' }, count: 4, points: 1 }]);
    });

    it('confirms once the fight holds it, for a moment', async () => {
      await click(addOf('Bandit'));
      expect(row('Bandit').textContent).toContain('4 in fight');
      expect(addOf('Bandit').textContent).toContain('✓');
      expect(announce).toHaveBeenCalledWith('Added Bandit. 4 in fight.');

      vi.advanceTimersByTime(1200);
      await settle();
      expect(addOf('Bandit').textContent!.trim()).toBe('Add 4');
    });

    it('confirms nothing when the fight did not take it', async () => {
      host.accepts = false;
      await click(addOf('Bandit'));
      expect(addOf('Bandit').textContent!.trim()).toBe('Add 4');
      expect(announce).not.toHaveBeenCalled();
    });

    it('confirms nothing when the fight fills up in another way', async () => {
      host.picks.set([{ adversary: ADVERSARIES[0], count: 1, points: 2 }]);
      await settle();
      expect(row('Dire Wolf').textContent).toContain('1 in fight');
      expect(announce).not.toHaveBeenCalled();
    });

    it('previews the row that is pointed at or has focus', async () => {
      nameOf('Bandit').focus();
      expect(host.preview).toMatchObject({ count: 4, points: 1 });
      nameOf('Bandit').blur();
      expect(host.preview).toBeNull();

      row('Dire Wolf').parentElement!.dispatchEvent(new Event('pointerenter'));
      expect(host.preview).toMatchObject({ adversary: { name: 'Dire Wolf' } });
      element.querySelector('ul')!.dispatchEvent(new Event('pointerleave'));
      expect(host.preview).toBeNull();
    });
  });

  describe('with a budget', () => {
    beforeEach(async () => {
      await create();
      host.budget.set(2);
      await settle();
    });

    it('says by how much a row goes over', () => {
      expect(row('Wolf Lord').textContent).toContain('3 points, 1 over');
      expect(row('Dire Wolf').textContent).not.toContain('over');
    });

    it('shows only what fits, and keeps focus when the added row goes away', async () => {
      await click(button('Fits what is left'));
      expect(names()).toEqual(['Bandit', 'Dire Wolf']);

      addOf('Dire Wolf').focus();
      await click(addOf('Dire Wolf'));
      expect(names()).toEqual([]);
      expect(summary()).toBe('0 of 3 adversaries: no points left');
      expect(document.activeElement).toBe(element.querySelector('[role=status]'));
      expect(host.preview).toBeNull();
    });
  });

  it('has no budget filter without a budget', async () => {
    await create();
    expect(button('Fits what is left')).toBeUndefined();
  });

  describe('filters', () => {
    beforeEach(() => create());

    it('waits for a pause in typing', async () => {
      type('wo');
      vi.advanceTimersByTime(100);
      type('wolf lo');
      vi.advanceTimersByTime(100);
      await settle();
      expect(names()).toHaveLength(3);

      vi.advanceTimersByTime(50);
      await settle();
      expect(names()).toEqual(['Wolf Lord']);
    });

    it('combines them, says what is active, and clears them all', async () => {
      await search('wolf');
      await click(element.querySelector('[aria-label="Tier 1"]')!);
      await click(button('Skulk'));
      const range = element.querySelector('select')!;
      range.value = 'MELEE';
      range.dispatchEvent(new Event('change'));
      await settle();

      expect(names()).toEqual(['Dire Wolf']);
      expect(summary()).toBe('1 of 3 adversaries: tier 1, Skulk, Melee range, “wolf”');

      await click(button('Clear filters'));
      expect(summary()).toBe('3 adversaries');
      expect(searchBox().value).toBe('');
      expect(range.value).toBe('');
      expect(document.activeElement).toBe(element.querySelector('[role=status]'));
    });

    it('says when no name matches', async () => {
      await search('wlof');
      expect(element.textContent).toContain('No adversary has “wlof” in its name.');
    });

    it('offers the matches that the other filters hide', async () => {
      await search('bandit');
      await click(button('Solo'));
      expect(element.textContent).toContain('“bandit” is in the name of 1 that the other filters hide.');

      await click(button('Show it'));
      expect(names()).toEqual(['Bandit']);
    });
  });

  describe('keyboard', () => {
    beforeEach(() => create());

    it('goes from the search into the list with what was typed, and back', async () => {
      searchBox().focus();
      type('wolf');
      await press('ArrowDown');
      expect(document.activeElement).toBe(nameOf('Dire Wolf'));

      await press('ArrowUp');
      expect(document.activeElement).toBe(searchBox());
    });

    it('moves between rows, on the names or on the Add buttons', async () => {
      nameOf('Bandit').focus();
      await press('ArrowDown');
      expect(document.activeElement).toBe(nameOf('Dire Wolf'));
      await press('End');
      expect(document.activeElement).toBe(nameOf('Wolf Lord'));
      await press('ArrowDown');
      expect(document.activeElement).toBe(nameOf('Wolf Lord'));
      await press('Home');
      expect(document.activeElement).toBe(nameOf('Bandit'));

      addOf('Bandit').focus();
      await press('ArrowDown');
      expect(document.activeElement).toBe(addOf('Dire Wolf'));
    });

    it('is one tab stop, at the row that had focus last', async () => {
      const tabbable = () => all('.row__name').filter(name => name.tabIndex === 0).map(name => name.textContent);
      expect(tabbable()).toEqual(['Bandit']);
      nameOf('Wolf Lord').focus();
      await settle();
      expect(tabbable()).toEqual(['Wolf Lord']);

      await search('dire');
      expect(tabbable()).toEqual(['Dire Wolf']);
    });

    it('uses Escape for the stat block and the search before a dialog around it gets it', async () => {
      const outside = vi.fn();
      element.addEventListener('keydown', outside);

      await click(nameOf('Bandit'));
      nameOf('Bandit').focus();
      await press('Escape');
      expect(all('app-adversary-card')).toHaveLength(0);
      await search('wolf');
      await press('Escape', searchBox());
      expect(searchBox().value).toBe('');
      expect(outside).not.toHaveBeenCalled();

      await press('Escape', searchBox());
      expect(outside).toHaveBeenCalledTimes(1);
    });
  });

  describe('loading', () => {
    it('says that it is loading', async () => {
      loaded = () => NEVER;
      fixture = TestBed.createComponent(TestHost);
      element = fixture.nativeElement;
      fixture.detectChanges();
      expect(summary()).toBe('Loading adversaries…');
    });

    it('says when loading failed and tries again', async () => {
      await create(() => throwError(() => new Error('offline')));
      expect(element.textContent).toContain("Couldn't load the adversaries.");

      loaded = () => of(ADVERSARIES);
      await click(button('Try again'));
      expect(names()).toHaveLength(3);
      expect(element.textContent).not.toContain("Couldn't load");
    });

    it('drops the list when the user signs out, and loads it for the next one', async () => {
      await create();
      user.set(null);
      await settle();
      expect(names()).toEqual([]);

      loaded = () => of([ADVERSARIES[1]]);
      user.set({ id: 2 });
      await settle();
      expect(names()).toEqual(['Wolf Lord']);
    });

    it('puts a long list on the page bit by bit', async () => {
      let reachEnd = () => undefined as void;
      vi.stubGlobal('IntersectionObserver', class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) { reachEnd = () => callback([{ isIntersecting: true }]); }
        observe = vi.fn();
        disconnect = vi.fn();
      });
      await create(() => of(Array.from({ length: 150 }, (_, id) => ({ ...ADVERSARIES[0], id, name: `Wolf ${id}` }))));
      expect(names()).toHaveLength(60);
      expect(summary()).toBe('150 adversaries');

      reachEnd();
      await settle();
      expect(names()).toHaveLength(120);

      nameOf('Wolf 0').focus();
      await press('End');
      expect(names()).toHaveLength(150);
      expect(document.activeElement).toBe(nameOf('Wolf 99'));
    });
  });
});
