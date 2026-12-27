import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { JournalStep } from '../journal-place';
import { JournalArrival } from './arrival';

@Component({
  template: `
    <button>A row of the list</button>
    @for (time of [timesDrawn()]; track time) { <div #main tabindex="-1">A page</div> }
    <textarea></textarea>
  `,
})
class View {
  readonly main = viewChild<ElementRef<HTMLElement>>('main');
  readonly timesDrawn = signal(1);
  readonly at = signal<JournalStep>({ kind: 'start' });
  readonly isThere = signal(true);

  constructor() {
    new JournalArrival({ main: this.main, at: this.at, isThere: this.isThere, beginsAtEnd: () => false });
  }
}

describe('JournalArrival', () => {
  let fixture: ComponentFixture<View>;
  let view: View;
  const find = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;
  const main = () => find('div');

  beforeEach(async () => {
    fixture = TestBed.createComponent(View);
    view = fixture.componentInstance;
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => fixture.nativeElement.remove());

  it.each([['takes the focus along from a button', 'button', 'div'], ['leaves the focus in a text box', 'textarea', 'textarea']])('%s', async (_, from, to) => {
    find(from).focus();
    view.at.set({ kind: 'page', pageId: 'silas' });
    await fixture.whenStable();

    expect(document.activeElement).toBe(find(to));
  });

  it('finds the old scroll place as soon as the text is there, also when the same place is drawn anew', async () => {
    view.isThere.set(false);
    view.at.set({ kind: 'page', pageId: 'silas', scroll: 300 });
    await fixture.whenStable();
    expect(main().scrollTop).toBe(0);
    view.isThere.set(true);
    await fixture.whenStable();
    expect(main().scrollTop).toBe(300);

    const before = main();
    view.timesDrawn.set(2);
    await fixture.whenStable();
    expect(main()).not.toBe(before);
    expect(main().scrollTop).toBe(300);
  });
});
