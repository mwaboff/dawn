import { InteractivityChecker } from '@angular/cdk/a11y';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignResponse } from '../../../../shared/models/campaign-api.model';
import { CountdownResponse } from '../../../../shared/models/countdown-api.model';
import { CampaignCountdowns } from '../campaign-countdowns.service';
import { GmScreenContext } from '../gm-screen-context.service';
import { CountdownBar } from './countdown-bar';

const BASE_URL = 'http://localhost:8080/api/dh/countdowns';
const LIST_URL = `${BASE_URL}?campaignId=7`;
const FAILED = { status: 500, statusText: 'Server Error' };

function countdown(id: number, overrides: Partial<CountdownResponse> = {}): CountdownResponse {
  return {
    id, campaignId: 7, name: `Countdown ${id}`, type: 'STANDARD', loopBehavior: 'NONE', startingValue: 8, currentValue: 5,
    displayOrder: id, createdAt: '', lastModifiedAt: '', ...overrides,
  };
}

describe('CountdownBar', () => {
  let fixture: ComponentFixture<CountdownBar>;
  let element: HTMLElement;
  let httpMock: HttpTestingController;
  let resize: (width: number) => void;
  let chipWidth: number;

  async function setUp(count: number): Promise<void> {
    TestBed.inject(GmScreenContext).setCampaign({ id: 7, fear: 0 } as CampaignResponse);
    fixture = TestBed.createComponent(CountdownBar);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.autoDetectChanges();
    httpMock.expectOne(LIST_URL).flush(Array.from({ length: count }, (_, index) => countdown(index + 1)));
    await fixture.whenStable();
  }

  const popover = () => document.querySelector<HTMLElement>('.popover');
  const title = () => popover()?.querySelector('h2')?.textContent?.trim();
  const button = (label: string, root: ParentNode = element) =>
    Array.from(root.querySelectorAll('button')).find(each => (each.ariaLabel ?? each.textContent?.trim()) === label || each.textContent?.trim() === label)!;
  const names = (root: ParentNode = element) => Array.from(root.querySelectorAll('app-countdown-chip:not(.is-left-out) .chip__name'), name => name.textContent);
  const values = () => Array.from(element.querySelectorAll('.chip__value'), value => value.textContent);
  async function press(target: HTMLElement): Promise<void> {
    target.focus();
    target.click();
    await fixture.whenStable();
  }
  async function escape(): Promise<void> {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
  }

  beforeEach(() => {
    chipWidth = 150;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return new DOMRect(0, 0, this.localName === 'app-countdown-chip' ? chipWidth : 0, 0);
    });
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: (entries: { contentRect: { width: number } }[]) => void) {
        resize = width => callback([{ contentRect: { width } }]);
      }
      observe(): void { /* The test says when the size changes. */ }
      unobserve(): void { /* Nothing to do. */ }
      disconnect(): void { /* Nothing to do. */ }
    });
    TestBed.configureTestingModule({
      imports: [CountdownBar],
      providers: [provideHttpClient(), provideHttpClientTesting(), GmScreenContext, CampaignCountdowns],
    });
    // Nothing has a size in jsdom, so nothing would count as visible.
    vi.spyOn(TestBed.inject(InteractivityChecker), 'isVisible').mockReturnValue(true);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    httpMock.verify();
  });

  it('says that it is loading, not that there are none', async () => {
    TestBed.inject(GmScreenContext).setCampaign({ id: 7, fear: 0 } as CampaignResponse);
    fixture = TestBed.createComponent(CountdownBar);
    element = fixture.nativeElement;
    fixture.autoDetectChanges();
    const add = () => element.querySelector('.countdowns__add')?.textContent?.trim();
    expect(element.textContent).toContain('Loading countdowns');
    expect(add()).toBe('+ Add');

    httpMock.expectOne(LIST_URL).flush([]);
    await fixture.whenStable();
    expect(element.textContent).not.toContain('Loading');
    expect(add()).toBe('Add countdown');
  });

  it('lists all of them on a phone, each with when it ticks and what happens at zero', async () => {
    TestBed.inject(GmScreenContext).setCampaign({ id: 7, fear: 0 } as CampaignResponse);
    fixture = TestBed.createComponent(CountdownBar);
    fixture.componentRef.setInput('isList', true);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.autoDetectChanges();
    httpMock.expectOne(LIST_URL).flush([countdown(1, { note: 'The bridge falls.' }), countdown(2, { type: 'LONG_TERM' }), countdown(3)]);
    await fixture.whenStable();
    // As wide as one chip, where a row would leave two out.
    resize(160);
    await fixture.whenStable();

    expect(names()).toEqual(['Countdown 1', 'Countdown 2', 'Countdown 3']);
    expect(Array.from(element.querySelectorAll('.countdowns__about'), about => about.textContent)).toEqual([
      'Tick down 1 on every action roll.\nAt zero: The bridge falls.',
      'Tick down 1 on a long rest.',
      'Tick down 1 on every action roll.',
    ]);
    expect(button('Add countdown')).toBeTruthy();
  });

  it('ticks with one click, and counts quick ones', async () => {
    await setUp(2);
    button('Tick Countdown 1 down by 1').click();
    button('Tick Countdown 1 down by 1').click();
    await fixture.whenStable();

    expect(values()).toEqual(['3', '5']);
    httpMock.expectOne(`${BASE_URL}/1/value`).flush(countdown(1, { currentValue: 4 }));
    const last = httpMock.expectOne(`${BASE_URL}/1/value`);
    expect(last.request.body).toEqual({ currentValue: 3 });
    last.flush(countdown(1, { currentValue: 3 }));
  });

  it('shows "Now" at zero, and ticks no further', async () => {
    await setUp(0);
    TestBed.inject(CampaignCountdowns).countdowns.set([countdown(1, { currentValue: 0 }), countdown(2, { currentValue: 0, startingValue: 0 })]);
    await fixture.whenStable();

    expect(values()).toEqual(['Now', 'Done']);
    button('Tick Countdown 1 down by 1').click();
    httpMock.expectNone(`${BASE_URL}/1/value`);
  });

  it('shows a tick that could not be saved, and saves it on another try', async () => {
    await setUp(1);
    button('Tick Countdown 1 down by 1').click();
    httpMock.expectOne(`${BASE_URL}/1/value`).flush('no', FAILED);
    await fixture.whenStable();
    expect(values()).toEqual(['4']);

    await press(button('Try again. Countdown 1 is not saved.'));
    const request = httpMock.expectOne(`${BASE_URL}/1/value`);
    expect(request.request.body).toEqual({ currentValue: 4 });
    request.flush(countdown(1, { currentValue: 4 }));
    expect(document.activeElement).toBe(element.querySelector('.chip__open'));
  });

  it('has one line for several that failed, and tries them all again', async () => {
    await setUp(3);
    for (const id of [1, 3]) {
      button(`Tick Countdown ${id} down by 1`).click();
      httpMock.expectOne(`${BASE_URL}/${id}/value`).flush('no', FAILED);
    }
    await fixture.whenStable();

    await press(button('Try again. 2 countdowns are not saved.'));
    for (const id of [1, 3]) httpMock.expectOne(`${BASE_URL}/${id}/value`).flush(countdown(id, { currentValue: 4 }));
    await fixture.whenStable();
    expect(element.querySelector('app-save-problem')).toBeNull();
    expect(values()).toEqual(['4', '5', '4']);
  });

  it('says that a countdown could not be deleted', async () => {
    await setUp(1);
    TestBed.inject(CampaignCountdowns).remove(1);
    httpMock.expectOne(`${BASE_URL}/1`).flush('no', FAILED);
    await fixture.whenStable();

    expect(button('Try again. Countdown 1 is not deleted.')).toBeTruthy();
  });

  it('says when the list could not be loaded, and loads it again', async () => {
    await setUp(0);
    TestBed.inject(CampaignCountdowns).reload();
    httpMock.expectOne(LIST_URL).flush('no', FAILED);
    await fixture.whenStable();
    expect(element.querySelector('app-save-problem')?.textContent).toContain("Couldn't load the countdowns.");

    await press(button("Try again. Couldn't load the countdowns."));
    httpMock.expectOne(LIST_URL).flush([countdown(1)]);
    await fixture.whenStable();
    expect(element.querySelector('app-save-problem')).toBeNull();
    expect(names()).toEqual(['Countdown 1']);
  });

  describe('with more than fit', () => {
    beforeEach(async () => {
      await setUp(10);
      resize(500);
      await fixture.whenStable();
    });

    it('shows the first ones in their order, and the number of the rest', async () => {
      expect(names()).toEqual(['Countdown 1', 'Countdown 2']);
      expect(button('8 more')).toBeTruthy();

      resize(900);
      await fixture.whenStable();
      expect(names()).toHaveLength(4);
      expect(button('6 more')).toBeTruthy();
    });

    it('fits more of them when their names are short', async () => {
      chipWidth = 105;
      TestBed.inject(CampaignCountdowns).countdowns.update(all => [...all]);
      await fixture.whenStable();

      expect(names()).toHaveLength(3);
      expect(button('7 more')).toBeTruthy();
    });

    it('opens the list with one click after another GM deleted the countdown in the window', async () => {
      await press(button('8 more'));
      await press(button('Countdown 9, 5 left', popover()!));
      TestBed.inject(CampaignCountdowns).reload();
      httpMock.expectOne(LIST_URL).flush(Array.from({ length: 8 }, (_, index) => countdown(index + 1)));
      await fixture.whenStable();
      expect(popover()).toBeNull();

      await press(button('6 more'));
      expect(title()).toBe('Countdowns');
    });

    it('shows all of them in the window, and ticks there', async () => {
      await press(button('8 more'));
      expect(title()).toBe('Countdowns');
      expect(names(popover()!)).toHaveLength(10);

      button('Tick Countdown 9 down by 1', popover()!).click();
      httpMock.expectOne(`${BASE_URL}/9/value`).flush(countdown(9, { currentValue: 4 }));
      await escape();
      expect(popover()).toBeNull();
      expect(document.activeElement).toBe(button('8 more'));
    });

    it('goes from the list to one of them and back', async () => {
      await press(button('8 more'));
      await press(button('Countdown 9, 5 left', popover()!));
      expect(title()).toBe('Countdown 9');

      await press(button('All countdowns', popover()!));
      expect(title()).toBe('Countdowns');
    });

    it('marks the number when one of the rest is not saved', async () => {
      TestBed.inject(CampaignCountdowns).setValue(9, 2);
      httpMock.expectOne(`${BASE_URL}/9/value`).flush('no', FAILED);
      await fixture.whenStable();

      expect(button('8 more').ariaLabel).toBe('8 more countdowns, not all saved');
    });

    it('puts the keyboard at a chip, or at the number when it has none', () => {
      fixture.componentInstance.focusCountdown(2);
      expect(document.activeElement).toBe(button('Countdown 2, 5 left'));

      fixture.componentInstance.focusCountdown(9);
      expect(document.activeElement).toBe(button('8 more'));
    });
  });

  describe('when a chip turns too wide for the row', () => {
    beforeEach(async () => {
      await setUp(3);
      resize(550);
      await fixture.whenStable();
    });

    async function widen(): Promise<void> {
      chipWidth = 170;
      TestBed.inject(CampaignCountdowns).countdowns.update(all => [...all]);
      await fixture.whenStable();
    }

    it('takes the keyboard from the chip to the number', async () => {
      button('Tick Countdown 3 down by 1').focus();
      await widen();

      expect(document.activeElement).toBe(button('1 more countdowns'));
    });

    it('leads there also after the window of that chip', async () => {
      await press(button('Countdown 3, 5 left'));
      await widen();
      await escape();

      expect(document.activeElement).toBe(button('1 more countdowns'));
    });
  });

  describe('making way for the rules', () => {
    beforeEach(() => setUp(1));

    async function makeWay(): Promise<void> {
      fixture.componentInstance.makeWay();
      await fixture.whenStable();
    }

    it('closes the window and leaves the keyboard at its chip', async () => {
      await press(button('Countdown 1, 5 left'));
      await makeWay();

      expect(popover()).toBeNull();
      expect(document.activeElement).toBe(button('Countdown 1, 5 left'));
    });

    it('keeps a form that has something typed in it', async () => {
      await press(button('Add countdown'));
      const name = popover()!.querySelector<HTMLInputElement>('#cd-name')!;
      name.value = 'Fog';
      name.dispatchEvent(new Event('input'));
      await makeWay();

      expect(title()).toBe('New countdown');
    });

    it('closes an untouched form', async () => {
      await press(button('Add countdown'));
      await makeWay();

      expect(popover()).toBeNull();
    });
  });

  describe('the window of one countdown', () => {
    beforeEach(async () => {
      await setUp(2);
      await press(button('Countdown 1, 5 left'));
    });

    it('opens from its chip, and closes with it', async () => {
      expect(title()).toBe('Countdown 1');

      await press(button('Countdown 1, 5 left'));
      expect(popover()).toBeNull();
    });

    /** As a mouse does it: the click beside the window and the one on the chip come before the page is drawn. */
    const pressOther = () => press(button('Countdown 2, 5 left'));

    it('asks nothing about the next countdown that was asked about this one', async () => {
      await press(popover()!.querySelector<HTMLElement>('[aria-label="Delete Countdown 1"]')!);
      await pressOther();

      expect(title()).toBe('Countdown 2');
      expect(button('Yes', popover()!)).toBeUndefined();
      expect(popover()!.querySelector('[aria-label="Delete Countdown 2"]')).toBeTruthy();
    });

    it('moves the keyboard into the next window, and back to the next chip', async () => {
      await pressOther();
      expect(document.activeElement).toBe(button('Tick 1', popover()!));

      await escape();
      expect(document.activeElement).toBe(button('Countdown 2, 5 left'));
    });

    it('edits it and comes back to it', async () => {
      await press(button('Edit', popover()!));
      const name = popover()!.querySelector<HTMLInputElement>('#cd-name')!;
      expect(document.activeElement).toBe(name);
      name.value = 'Third Toll';
      name.dispatchEvent(new Event('input'));
      popover()!.querySelector('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();

      const request = httpMock.expectOne(`${BASE_URL}/1`);
      expect(request.request.body.name).toBe('Third Toll');
      // An answer that is still coming has to find the form.
      await escape();
      expect(title()).toBe('Edit countdown');
      request.flush(countdown(1, { name: 'Third Toll' }));
      await fixture.whenStable();
      expect(title()).toBe('Third Toll');
      expect(names()).toEqual(['Third Toll', 'Countdown 2']);
    });

    it('goes away when another GM deletes the countdown', async () => {
      TestBed.inject(CampaignCountdowns).reload();
      httpMock.expectOne(LIST_URL).flush([countdown(2)]);
      await fixture.whenStable();

      expect(popover()).toBeNull();
    });

    it('deletes it after a second click, and leaves the keyboard at "Add"', async () => {
      await press(popover()!.querySelector<HTMLElement>('app-inline-delete-confirm button')!);
      await press(Array.from(popover()!.querySelectorAll<HTMLElement>('app-inline-delete-confirm button'))[0]);
      httpMock.expectOne(`${BASE_URL}/1`).flush(null);
      await fixture.whenStable();

      expect(popover()).toBeNull();
      expect(names()).toEqual(['Countdown 2']);
      expect(document.activeElement).toBe(button('Add countdown'));
    });
  });

  it('adds one, and a click beside the form or on a chip does not lose it', async () => {
    await setUp(1);
    await press(button('Add countdown'));
    const name = popover()!.querySelector<HTMLInputElement>('#cd-name')!;
    name.value = 'Fog';
    name.dispatchEvent(new Event('input'));
    document.body.click();
    await press(button('Countdown 1, 5 left'));
    expect(title()).toBe('New countdown');
    expect(document.activeElement).toBe(name);
    popover()!.querySelector('form')!.dispatchEvent(new Event('submit'));
    httpMock.expectOne(BASE_URL).flush(countdown(3, { name: 'Fog' }));
    await fixture.whenStable();

    expect(popover()).toBeNull();
    expect(names()).toEqual(['Countdown 1', 'Fog']);
  });
});
