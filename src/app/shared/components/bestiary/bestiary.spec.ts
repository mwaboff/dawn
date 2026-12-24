import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { NEVER, Observable, defer, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/services/auth.service';
import { AdversaryService } from '../../services/adversary.service';
import { AdversaryData } from '../adversary-card/adversary-card.model';
import { Bestiary } from './bestiary';
import { AddProgress, BestiaryPick } from './bestiary.model';

const ADVERSARIES: AdversaryData[] = [
  { id: 1, name: 'Dire Wolf', tier: 1, adversaryType: 'SKULK', difficulty: 12, hitPointMax: 4, stressMax: 3, majorThreshold: 5, severeThreshold: 9, attackModifier: 2, attackRange: 'MELEE', damage: { notation: '1d6+2 phy', damageType: 'PHYSICAL' }, description: 'A very big wolf.' },
  { id: 2, name: 'Wolf Lord', tier: 2, adversaryType: 'LEADER', difficulty: 15, hitPointMax: 6, stressMax: 5, majorThreshold: 8, severeThreshold: 16, attackModifier: -1, attackRange: 'FAR', weaponName: 'Longbow', features: [{ name: 'Flight', description: 'While flying, the Wolf Lord cannot be reached from the ground.' }] },
  { id: 3, name: 'Bandit', tier: 1, adversaryType: 'MINION', difficulty: 10, hitPointMax: 1, stressMax: 1, majorThreshold: 0, severeThreshold: 0, attackRange: 'MELEE' },
];

@Component({
  imports: [Bestiary],
  template: `<app-bestiary [partySize]="4" [startTier]="startTier()" [inFight]="inFight()" [addProgress]="addProgress()" [pointsLeftWith]="pointsLeftWith()" (picked)="onPicked($event)" (previewed)="preview = $event" />`,
})
class TestHost {
  readonly picks = signal<BestiaryPick[]>([]);
  readonly startTier = signal<number | undefined>(undefined);
  /** Only a host that has to ask a server gives any. */
  readonly addProgress = signal<ReadonlyMap<number, AddProgress> | undefined>(undefined);
  readonly budget = signal<number | undefined>(undefined);
  /** False stands for a fight that never took the adversary. */
  accepts = true;
  preview: BestiaryPick | null = null;

  readonly inFight = computed(() => {
    const counts = new Map<number, number>();
    for (const { adversary, count } of this.picks()) counts.set(adversary.id, (counts.get(adversary.id) ?? 0) + count);
    return counts;
  });
  readonly pointsLeftWith = computed(() => {
    const budget = this.budget();
    if (budget === undefined) return undefined;
    const left = this.picks().reduce((sum, { points }) => sum - points, budget);
    return ({ points }: BestiaryPick) => left - points;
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

  /** Angular renders on a timeout or a frame, whichever is first, and the timeout only fires when this clock moves. */
  async function settle(): Promise<void> {
    let stable = false;
    const rendered = fixture.whenStable().then(() => (stable = true));
    while (!stable) await vi.advanceTimersByTimeAsync(1);
    await rendered;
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
    // Another spec file can leave frames switched off. Without them here, every run is that run.
    vi.stubGlobal('requestAnimationFrame', () => 0);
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

  describe('the tier to start on', () => {
    beforeEach(() => create());

    async function startOn(tier: number): Promise<void> {
      host.startTier.set(tier);
      await settle();
    }

    it('shows that tier from when it is known, and follows it', async () => {
      await startOn(2);
      expect(names()).toEqual(['Wolf Lord']);

      await startOn(1);
      expect(names()).toEqual(['Bandit', 'Dire Wolf']);
    });

    it('leaves the tiers the GM chose', async () => {
      await click(element.querySelector<HTMLElement>('[aria-label="Tier 1"]')!);

      await startOn(2);

      expect(names()).toEqual(['Bandit', 'Dire Wolf']);
    });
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

    it('sorts by a column, highest first, and turns round on a second press', async () => {
      expect(names()).toEqual(['Bandit', 'Dire Wolf', 'Wolf Lord']);
      await click(button('Difficulty'));
      expect(names()).toEqual(['Wolf Lord', 'Dire Wolf', 'Bandit']);
      expect(button('Difficulty').getAttribute('aria-pressed')).toBe('true');
      expect(button('Difficulty').getAttribute('aria-label')).toBe('Difficulty, highest first');

      await click(button('Difficulty'));
      expect(names()).toEqual(['Bandit', 'Dire Wolf', 'Wolf Lord']);
      expect(button('Difficulty').getAttribute('aria-label')).toBe('Difficulty, lowest first');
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

    it('says how many are on their way, were not added or are not known, where that takes a request', async () => {
      host.addProgress.set(new Map([[3, { onTheWay: 8, failed: 4, unknown: 0 }], [1, { onTheWay: 0, failed: 0, unknown: 1 }]]));
      await settle();

      expect(row('Bandit').textContent).toContain('8 on the way');
      expect(row('Bandit').textContent).toContain('4 not added');
      expect(row('Bandit').textContent).not.toContain('not confirmed');
      expect(row('Dire Wolf').textContent).toContain('1 not confirmed');
    });

    it('takes every press but not a held Enter there', async () => {
      const held = () => new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
      const inBuilder = held();
      addOf('Bandit').dispatchEvent(inBuilder);
      expect(inBuilder.defaultPrevented).toBe(false);

      host.addProgress.set(new Map());
      await settle();
      const inFight = held();
      addOf('Bandit').dispatchEvent(inFight);
      expect(inFight.defaultPrevented).toBe(true);

      await click(addOf('Bandit'));
      await click(addOf('Bandit'));
      expect(host.picks()).toHaveLength(2);
    });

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
      await settle();
      expect(host.preview).toMatchObject({ count: 4, points: 1 });
      nameOf('Bandit').blur();
      await settle();
      expect(host.preview).toBeNull();

      row('Dire Wolf').parentElement!.dispatchEvent(new Event('pointerenter'));
      await settle();
      expect(host.preview).toMatchObject({ adversary: { name: 'Dire Wolf' } });
      element.querySelector('ul')!.dispatchEvent(new Event('pointerleave'));
      await settle();
      expect(host.preview).toBeNull();
    });

    it.each([
      ['the search finds nothing', () => search('xyz')],
      ['a filter hides the row', () => click(button('Leader'))],
      ['the user signs out', async () => { user.set(null); await settle(); }],
    ])('ends the preview when %s, for good', async (_, hideRow) => {
      row('Dire Wolf').parentElement!.dispatchEvent(new Event('pointerenter'));
      await settle();
      expect(host.preview).not.toBeNull();

      await hideRow();
      expect(host.preview).toBeNull();
      user.set({ id: 1 });
      await settle();
      const clear = button('Clear filters');
      if (clear) await click(clear);
      expect(names()).toHaveLength(3);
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
      expect(summary()).toBe('0 of 3 adversaries: fits what is left');
      expect(element.textContent).toContain('Nothing fits the points that are left.');
      expect(announce).toHaveBeenCalledWith('Added Dire Wolf. 1 in fight.');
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

    it('puts names first until a number is picked to sort by', async () => {
      // In the name of Bandit, and in what Wolf Lord's feature says.
      await search('an');
      expect(names()).toEqual(['Bandit', 'Wolf Lord']);

      await click(button('HP'));
      expect(names()).toEqual(['Wolf Lord', 'Bandit']);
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

    it('says when nothing matches the search', async () => {
      await search('wlof');
      expect(element.textContent).toContain('Nothing about any adversary matches “wlof”.');
    });

    it('says on the row what the search found, unless the row shows it', async () => {
      await search('flight');
      expect(names()).toEqual(['Wolf Lord']);
      expect(row('Wolf Lord').querySelector('.row__kind')!.textContent).toContain('Found in Flight');

      await search('wolf');
      expect(element.querySelector('.row__found-in')).toBeNull();
    });

    it('offers the matches that the other filters hide', async () => {
      await search('bandit');
      await click(button('Solo'));
      expect(element.textContent).toContain('“bandit” finds 1 that the other filters hide.');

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

  // Without a real layout, rows are given a place: 100 px each, and 1000 px more for an open stat block.
  describe('keeping the place in the list', () => {
    let list: HTMLElement;

    const placeOf = (target: HTMLElement) => {
      const rows = all('app-bestiary-row');
      const index = rows.indexOf(target.closest('app-bestiary-row')!);
      const above = rows.slice(0, index).reduce((sum, item) => sum + (item.querySelector('app-adversary-card') ? 1100 : 100), 0);
      return above - list.scrollTop - document.documentElement.scrollTop;
    };

    beforeEach(async () => {
      await create();
      list = element.querySelector('app-bestiary-list')!;
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        const top = this.closest('app-bestiary-row') ? placeOf(this) : 0;
        return { top, bottom: this === list ? 5000 : top + 100 } as DOMRect;
      });
      document.documentElement.scrollTop = 0;
    });

    afterEach(() => {
      vi.restoreAllMocks();
      document.documentElement.scrollTop = 0;
    });

    /** Bandit's open block is above, so the row of Dire Wolf is 50 px below the top. */
    const openTwo = async (scroller: HTMLElement) => {
      await click(nameOf('Bandit'));
      scroller.scrollTop = 1050;
      const before = placeOf(nameOf('Dire Wolf'));
      await click(nameOf('Dire Wolf'));
      expect(before).toBe(50);
      expect(placeOf(nameOf('Dire Wolf'))).toBe(before);
    };

    it('scrolls the list when that is what scrolls', async () => {
      list.style.overflowY = 'auto';
      Object.defineProperties(list, { scrollHeight: { value: 3000 }, clientHeight: { value: 500 } });
      await openTwo(list);
      expect(list.scrollTop).toBe(50);
      expect(document.documentElement.scrollTop).toBe(0);
    });

    it('scrolls the page when the list has no height of its own', async () => {
      await openTwo(document.documentElement);
      expect(document.documentElement.scrollTop).toBe(50);
      expect(list.scrollTop).toBe(0);
    });

    it('goes back to the top after a filter or a sort', async () => {
      list.scrollTop = 300;
      await click(button('Skulk'));
      expect(list.scrollTop).toBe(0);

      list.scrollTop = 300;
      await click(button('HP'));
      expect(list.scrollTop).toBe(0);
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
