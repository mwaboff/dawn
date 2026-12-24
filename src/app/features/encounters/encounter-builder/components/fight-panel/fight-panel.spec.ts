import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { AdversaryData } from '../../../../../shared/components/adversary-card/adversary-card.model';
import { EncounterDraft } from '../../encounter-draft';
import { FightPanel } from './fight-panel';

const guard: AdversaryData = { id: 2, name: 'Bladed Guard', tier: 1, adversaryType: 'STANDARD' };
const rat: AdversaryData = { id: 3, name: 'Giant Rat', tier: 1, adversaryType: 'MINION' };

describe('FightPanel', () => {
  let fixture: ComponentFixture<FightPanel>;
  let draft: EncounterDraft;

  beforeEach(async () => {
    fixture = TestBed.createComponent(FightPanel);
    document.body.append(fixture.nativeElement);
    draft = new EncounterDraft();
    fixture.componentRef.setInput('draft', draft);
    await fixture.whenStable();
  });
  afterEach(() => fixture.nativeElement.remove());

  const text = (selector: string) => fixture.nativeElement.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim();
  async function click(selector: string): Promise<void> {
    fixture.nativeElement.querySelector(selector).click();
    await fixture.whenStable();
  }

  it('says how to start, with the points there are', () => {
    expect(text('.fight__empty')).toBe('Add adversaries from the list. You have 14 points for 4 players.');
  });

  it('keeps the budget outside of what scrolls', () => {
    expect(fixture.nativeElement.querySelector('.fight__body app-battle-point-meter')).toBeNull();
    expect(fixture.debugElement.query(By.css('app-battle-point-meter'))).toBeTruthy();
  });

  it('previews a whole group of Minions', async () => {
    draft.add(guard, 1);
    fixture.componentRef.setInput('nextPick', { adversary: rat, count: 4, points: 1 });
    await fixture.whenStable();

    expect(text('.meter__preview')).toBe('With 4 × Giant Rat: 3 of 15. 12 left.');
  });

  it('lights up the row that was added to', async () => {
    draft.add(guard, 1);
    draft.add(rat, 4);
    fixture.componentRef.setInput('lastAdded', { adversary: rat, count: 4, points: 1 });
    await fixture.whenStable();

    expect(text('.fight__row--added .row__name')).toContain('Giant Rat');
  });

  it('brings the added row into view by scrolling its own list, and nothing else', async () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    const body: HTMLElement = fixture.nativeElement.querySelector('.fight__body');
    Object.defineProperty(body, 'scrollTop', { value: 0, writable: true });
    let rowTop = 350;
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return (this === body ? { top: 100, bottom: 300 } : { top: rowTop, bottom: rowTop + 40 }) as DOMRect;
    });
    const add = async () => {
      fixture.componentRef.setInput('lastAdded', { adversary: rat, count: 4 });
      await fixture.whenStable();
    };

    draft.add(rat, 4);
    await add();
    expect(body.scrollTop).toBe(90);

    rowTop = 60;
    await add();
    expect(body.scrollTop).toBe(50);

    expect(scrollIntoView).not.toHaveBeenCalled();
    rects.mockRestore();
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
  });

  describe('scene', () => {
    beforeEach(async () => {
      draft.setEnvironment({ id: 9, name: 'Collapsing Bridge', description: '', cardType: 'environment' });
      await fixture.whenStable();
    });

    it('is shown, at no cost', () => {
      expect(text('.fight__environment-name')).toBe('Collapsing Bridge');
      expect(draft.budget().spent).toBe(0);
      expect(fixture.nativeElement.querySelector('.fight__choose').getAttribute('aria-label')).toBe('Change the environment');
    });

    it('can be removed, and focus stays there', async () => {
      await click('[aria-label="Remove Collapsing Bridge"]');

      expect(draft.environmentId()).toBeUndefined();
      expect(text('.fight__environment')).toBe('No environment');
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Choose an environment');
    });
  });

  describe('notes', () => {
    const box = () => fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement | null;

    it('always show when there are any', async () => {
      draft.description.set('Rain');
      await fixture.whenStable();

      expect(box()!.value).toBe('Rain');
    });

    it('open with the cursor in the box, and stay open when they are emptied', async () => {
      expect(box()).toBeNull();
      await click('.fight__add-notes');
      expect(document.activeElement).toBe(box());

      for (const value of ['Rain', '']) {
        box()!.value = value;
        box()!.dispatchEvent(new Event('input'));
        await fixture.whenStable();
        expect(draft.description()).toBe(value);
      }

      expect(box()).not.toBeNull();
    });
  });
});
