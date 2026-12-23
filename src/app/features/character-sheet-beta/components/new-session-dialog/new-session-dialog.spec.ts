import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NewSession, NewSessionChoice, NewSessionDialog } from './new-session-dialog';

const NOTHING = { update: {}, summary: [], stillActive: [] };
const CARD = { ...NOTHING, summary: [{ title: 'Lantern Wall', detail: 'can be used again' }] };

describe('NewSessionDialog', () => {
  let fixture: ComponentFixture<NewSessionDialog>;
  let choices: NewSessionChoice[];
  let cancels: number;

  beforeEach(() => {
    choices = [];
    cancels = 0;
  });

  function open(session: Partial<NewSession>): void {
    fixture = TestBed.createComponent(NewSessionDialog);
    fixture.componentRef.setInput('session', { changes: NOTHING, prayerDice: null, status: 'asking', ...session });
    fixture.componentInstance.confirmed.subscribe(choice => choices.push(choice));
    fixture.componentInstance.cancelled.subscribe(() => cancels++);
    fixture.detectChanges();
  }

  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent!.replace(/\s+/g, ' ');
  const buttons = () => Array.from(root().querySelectorAll('button'), ({ textContent }) => textContent!.trim());
  const checkbox = () => root().querySelector<HTMLInputElement>('input[type=checkbox]');

  function press(label: string): void {
    root().querySelectorAll('button')[buttons().indexOf(label)].click();
  }

  it('shows what will change', () => {
    open({ changes: { ...CARD, stillActive: ['Quiet Step'] } });

    expect(text()).toContain('can be used again');
    expect(text()).toContain('Still switched on: Quiet Step');

    press('Update sheet');

    expect(choices).toEqual([{ rollPrayerDice: false }]);
  });

  it('says so when nothing would change, and offers nothing to confirm', () => {
    open({});

    expect(text()).toContain('Nothing on your sheet needs to change.');
    expect(buttons()).toEqual(['Close']);
  });

  it('offers to roll Prayer Dice, and says which ones that replaces', () => {
    open({ prayerDice: [{ value: 2, spent: false }, { value: 4, spent: true }] });

    expect(text()).toContain('Replaces the 2 on your sheet, including 1 you haven’t spent.');

    press('Update sheet');

    expect(choices).toEqual([{ rollPrayerDice: true }]);
  });

  it('mentions no unspent dice when there are none', () => {
    open({ prayerDice: [{ value: 4, spent: true }] });

    expect(text()).toContain('Replaces the 1 on your sheet.');
  });

  it('keeps the Prayer Dice of a player who doesn’t want new ones', () => {
    open({ changes: CARD, prayerDice: [] });

    checkbox()!.click();
    fixture.detectChanges();
    press('Update sheet');

    expect(choices).toEqual([{ rollPrayerDice: false }]);
  });

  it('has nothing left to do without the Prayer Dice', () => {
    open({ prayerDice: [] });
    expect(text()).toContain('None of your cards need to change.');

    checkbox()!.click();
    fixture.detectChanges();

    expect(buttons()).toEqual(['Close']);
  });

  it('can’t be confirmed twice or closed while it is saving', () => {
    open({ changes: CARD, status: 'saving' });

    press('Updating…');
    press('Cancel');

    expect(choices).toEqual([]);
    expect(cancels).toBe(0);
  });

  it('says when it may not have saved', () => {
    open({ changes: CARD, status: 'failed' });

    expect(root().querySelector('[role=alert]')?.textContent).toContain('That may not have saved.');
    expect(buttons()).toEqual(['Cancel', 'Update sheet']);
  });
});
