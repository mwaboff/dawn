import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STAGE_TABS, StageTabId, StageTabMarks } from '../stage-tab.model';
import { createTabOrder } from '../tab-order';
import { EscapeStack } from '../../../../../shared/services/escape-stack.service';
import { StageTabs } from './stage-tabs';

@Component({
  imports: [StageTabs],
  template: `
    <textarea></textarea>
    <app-stage-tabs #row [tabs]="order.tabs()" [(active)]="active" [marks]="marks()" [isBar]="isBar()" [isReordered]="order.isChanged()" (moved)="order.move($event)" (orderReset)="order.reset()" (reorderFinished)="finished()" />
  `,
})
class Host {
  readonly order = createTabOrder({ tabs: STAGE_TABS, name: 'test', isBrowser: true });
  readonly active = signal<StageTabId>('journal');
  readonly marks = signal<StageTabMarks>({});
  readonly isBar = signal(false);
  readonly finished = vi.fn();
}

describe('StageTabs', () => {
  let fixture: ComponentFixture<Host>;
  let element: HTMLElement;

  const all = (selector: string) => Array.from(element.querySelectorAll<HTMLElement>(selector));
  const labels = () => all('.tabs__tab, .tabs__name').map(each => each.textContent);
  const button = (name: string) =>
    all('button').find(each => (each.getAttribute('aria-label') ?? each.textContent?.trim()) === name)!;
  const said = () => all('[role="status"]')[1].textContent;
  const isReordering = () => !!element.querySelector('[role="group"][aria-label="Tab order"]');
  const notes = () => element.querySelector('textarea')!;

  /** A press as a browser makes it: it takes the focus to what is pressed. */
  async function click(name: string): Promise<void> {
    const target = button(name);
    target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    target.focus();
    target.click();
    await fixture.whenStable();
  }
  function press(key: string, target: Element = document.activeElement!): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }
  const drag = () => fixture.debugElement.queryAll(By.directive(CdkDrag)).map(each => each.injector.get(CdkDrag));
  /** The CDK has put a placeholder where the tab was, which the test browser cannot do for it. */
  function start(item: CdkDrag): void {
    vi.spyOn(item, 'getPlaceholderElement').mockReturnValue(item.element.nativeElement);
    item.started.emit({ source: item } as never);
  }
  /** What the CDK reports from a drag; the test browser has no layout to drag across. */
  async function dragTab(previousIndex: number, currentIndex: number): Promise<void> {
    const item = drag()[previousIndex];
    item.element.nativeElement.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    start(item);
    (document.activeElement as HTMLElement).blur();
    const list = fixture.debugElement.query(By.directive(CdkDropList)).injector.get(CdkDropList);
    list.dropped.emit({ previousIndex, currentIndex, item } as CdkDragDrop<unknown>);
    await fixture.whenStable();
  }

  beforeEach(async () => {
    localStorage.clear();
    fixture = TestBed.createComponent(Host);
    element = fixture.nativeElement;
    document.body.append(element);
    await fixture.whenStable();
  });

  afterEach(() => element.remove());

  it('gives each tab a button to move it earlier and later', async () => {
    await click('Reorder tabs');

    expect(all('[data-move]').map(each => each.getAttribute('aria-label'))).toEqual([
      'Move Journal earlier', 'Move Journal later',
      'Move Rules earlier', 'Move Rules later',
      'Move Fight earlier', 'Move Fight later',
    ]);
    expect(document.activeElement).toBe(button('Move Journal later'));
    expect(element.querySelector('[role="tab"]')).toBeNull();
  });

  it('keeps the name of each panel while reordering', async () => {
    await click('Reorder tabs');

    expect(element.querySelector('#stage-tab-rules')?.textContent).toBe('Rules');
  });

  it('moves a tab, keeps the focus on it and says where it is now', async () => {
    await click('Reorder tabs');
    await click('Move Journal later');

    expect(labels()).toEqual(['Rules', 'Journal', 'Fight']);
    expect(document.activeElement).toBe(button('Move Journal later'));
    expect(said()).toBe('Journal is now tab 2 of 3');

    await click('Move Journal later');
    expect(labels()).toEqual(['Rules', 'Fight', 'Journal']);
    expect(said()).toBe('Journal is now tab 3 of 3');

    await click('Move Journal earlier');
    expect(labels()).toEqual(['Rules', 'Journal', 'Fight']);
    expect(document.activeElement).toBe(button('Move Journal earlier'));
  });

  it('leaves the ends of the row where they are, without losing the focus', async () => {
    await click('Reorder tabs');
    expect(button('Move Journal earlier').getAttribute('aria-disabled')).toBe('true');
    expect(button('Move Fight later').getAttribute('aria-disabled')).toBe('true');

    await click('Move Journal earlier');
    expect(labels()).toEqual(['Journal', 'Rules', 'Fight']);
    expect(document.activeElement).toBe(button('Move Journal earlier'));
  });

  it('goes back to the first order, and says so', async () => {
    await click('Reorder tabs');
    await click('Move Fight earlier');
    await click('Reset order');

    expect(labels()).toEqual(['Journal', 'Rules', 'Fight']);
    expect(said()).toBe('Order reset: Journal, Rules, Fight');
    expect(isReordering()).toBe(true);
  });

  it('finishes with "Done", which gives the focus back to "Reorder"', async () => {
    await click('Reorder tabs');
    await click('Done');

    expect(isReordering()).toBe(false);
    expect(document.activeElement).toBe(button('Reorder tabs'));
  });

  it('finishes with Escape, wherever the focus is', async () => {
    await click('Reorder tabs');
    notes().focus();

    expect(press('Escape').defaultPrevented).toBe(true);

    expect(isReordering()).toBe(false);
    // The GM was elsewhere, and stays there.
    expect(document.activeElement).toBe(notes());
    expect(press('Escape').defaultPrevented).toBe(false);
  });

  it('keeps reordering on Escape in the middle of a drag, and not after it', async () => {
    button('Reorder tabs').click();
    await fixture.whenStable();
    start(drag()[0]);

    press('Escape', notes());
    await fixture.whenStable();
    expect(isReordering()).toBe(true);

    await dragTab(0, 1);
    press('Escape', notes());
    await fixture.whenStable();
    expect(isReordering()).toBe(false);
  });

  it('closes nothing that is open with Escape in the middle of a drag, without "Reorder" too', async () => {
    const earlier = vi.fn();
    const remove = TestBed.inject(EscapeStack).add(earlier);
    start(drag()[0]);

    expect(press('Escape', notes()).defaultPrevented).toBe(true);
    expect(earlier).not.toHaveBeenCalled();

    await dragTab(0, 1);
    press('Escape', notes());
    expect(earlier).toHaveBeenCalledTimes(1);
    remove();
  });

  it('leaves Escape to what was opened after reordering', async () => {
    await click('Reorder tabs');
    const later = vi.fn();
    const remove = TestBed.inject(EscapeStack).add(later);

    press('Escape', notes());
    expect(later).toHaveBeenCalledOnce();
    expect(isReordering()).toBe(true);

    remove();
    press('Escape', notes());
    expect(isReordering()).toBe(false);
  });

  it('offers "Reset order" only when there is something to reset', async () => {
    await click('Reorder tabs');
    expect(button('Reset order').getAttribute('aria-disabled')).toBe('true');
    await click('Reset order');
    expect(said()).toBe('');

    await click('Move Fight earlier');
    expect(button('Reset order').getAttribute('aria-disabled')).toBe('false');
  });

  it('cancels no other key, so that Enter, Space and Tab still work', async () => {
    expect(press('Enter', button('Reorder tabs')).defaultPrevented).toBe(false);
    await click('Reorder tabs');

    for (const key of ['Enter', ' ', 'Tab']) expect(press(key).defaultPrevented).toBe(false);
  });

  it('opens nothing as a bar with the second tap of two, where the first was on a window that lay over it', async () => {
    const { active, isBar } = fixture.componentInstance;
    const tap = (target: EventTarget, timeStamp: number, detail = 1) =>
      target.dispatchEvent(Object.defineProperty(new MouseEvent('click', { bubbles: true, detail }), 'timeStamp', { value: timeStamp }));
    isBar.set(true);
    await fixture.whenStable();

    tap(notes(), 1000);
    tap(button('Rules'), 1150);
    expect(active()).toBe('journal');

    // From tab to tab it may go quickly, and Enter is no second tap.
    tap(button('Rules'), 2000);
    tap(button('Fight'), 2150);
    expect(active()).toBe('fight');
    tap(notes(), 3000);
    tap(button('Rules'), 3150, 0);
    expect(active()).toBe('rules');
  });

  it('moves along the tabs with the keys in their new order', async () => {
    await click('Reorder tabs');
    await click('Move Fight earlier');
    await click('Move Fight earlier');
    await click('Done');
    button('Fight').focus();

    press('ArrowRight');
    expect(document.activeElement).toBe(button('Journal'));
    press('End');
    expect(document.activeElement).toBe(button('Rules'));
    press('Home');
    expect(document.activeElement).toBe(button('Fight'));
  });

  it('moves a mark along with its tab', async () => {
    fixture.componentInstance.marks.set({ fight: { text: '1 in progress', isProblem: false } });
    await dragTab(2, 0);

    expect(labels()).toEqual(['Fight, 1 in progress', 'Journal', 'Rules']);
  });

  it('leaves the button for the order to the page when it is a bar, and says when the GM is done', async () => {
    const host = fixture.componentInstance;
    host.isBar.set(true);
    await fixture.whenStable();
    expect(button('Reorder tabs')).toBeUndefined();

    fixture.debugElement.query(By.directive(StageTabs)).componentInstance.startReordering();
    await fixture.whenStable();
    expect(document.activeElement).toBe(button('Move Journal later'));

    await click('Done');
    expect(host.finished).toHaveBeenCalledOnce();
    expect(isReordering()).toBe(false);
  });

  describe('dragging', () => {
    it('moves a tab and says where it is now', async () => {
      await dragTab(2, 0);

      expect(labels()).toEqual(['Fight', 'Journal', 'Rules']);
      expect(said()).toBe('Fight is now tab 1 of 3');
      expect(document.activeElement).toBe(button('Fight'));
    });

    it('keeps the dragged tab in the row, while the pointer goes on', () => {
      const [item] = drag();
      const rect = (left: number, right: number) => ({ left, right }) as DOMRect;
      vi.spyOn(element.querySelector('.tabs')!, 'getBoundingClientRect').mockReturnValue(rect(100, 500));
      vi.spyOn(item.element.nativeElement, 'getBoundingClientRect').mockReturnValue(rect(100, 200));
      const nudge = () => element.querySelector<HTMLElement>('.tabs')!.style.getPropertyValue('--tabs-nudge');
      const moveBy = (x: number) => {
        fixture.debugElement.query(By.directive(CdkDrag)).triggerEventHandler('cdkDragMoved', { source: item, distance: { x, y: 0 } });
        fixture.detectChanges();
        return nudge();
      };
      start(item);

      expect(moveBy(250)).toBe('0px');
      expect(moveBy(340)).toBe('-40px');
      expect(moveBy(-30)).toBe('30px');
    });

    it('gives the focus back to the notes, say, if it was there', async () => {
      notes().focus();
      await dragTab(2, 0);

      expect(document.activeElement).toBe(notes());
    });

    it('does not open the tab it lets go of', async () => {
      await dragTab(1, 2);
      button('Rules').click();
      expect(fixture.componentInstance.active()).toBe('journal');

      await click('Rules');
      expect(fixture.componentInstance.active()).toBe('rules');
    });

    it('opens a tab with the keyboard straight after', async () => {
      await dragTab(1, 2);
      press('Enter', button('Rules'));
      button('Rules').click();

      expect(fixture.componentInstance.active()).toBe('rules');
    });

    it('waits for a long press on a touch screen, so that a tap opens and a swipe scrolls', () => {
      expect(drag()[0].dragStartDelay).toEqual({ touch: 300, mouse: 0 });
    });
  });
});
