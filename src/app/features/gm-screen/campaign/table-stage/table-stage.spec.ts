import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DiceRollerService } from '../../../../core/services/dice-roller.service';
import { EncounterRunResponse } from '../../../../shared/models/encounter-run-api.model';
import { ScreenKind, ScreenLayout } from '../../../../shared/services/screen-layout.service';
import { installResizeObserverStub } from '../../../../shared/testing/resize-observer.stub';
import { CampaignCountdowns } from '../campaign-countdowns.service';
import { LastFight } from '../../../../shared/services/last-fight.service';
import { CampaignFights } from '../campaign-fights.service';
import { GmNotes, NotesStatus } from '../gm-notes.service';
import { GmScreenContext } from '../gm-screen-context.service';
import { EncounterBuilderPanel } from '../panels/encounter-builder-panel/encounter-builder-panel';
import { GmNotesPanel } from '../panels/gm-notes-panel/gm-notes-panel';
import { TableStage } from './table-stage';

@Component({ selector: 'app-gm-notes-panel', template: '<textarea></textarea>' })
class NotesStub {}

@Component({ selector: 'app-encounter-builder-panel', template: '<input />' })
class FightStub {}

describe('TableStage', () => {
  let fixture: ComponentFixture<TableStage>;
  let element: HTMLElement;
  const inProgress = signal<readonly EncounterRunResponse[]>([]);
  const hasFailedMarks = signal(false);
  const notesStatus = signal<NotesStatus>('saved');
  const tooLongBy = signal(0);
  const screen = signal<ScreenKind>('desktop');
  const failures = signal(new Map<number, string>());
  const askedFor = signal<number | null>(null);

  const tabs = () => Array.from(element.querySelectorAll<HTMLElement>('[role="tab"]'));
  const labels = () => tabs().map(tab => tab.textContent);
  const announced = () => element.querySelector('[role="status"]')?.textContent;
  const selected = () => tabs().find(tab => tab.ariaSelected === 'true')?.textContent;
  /** The panel in sight, found the way a screen reader finds its name. */
  const panel = () => element.querySelector<HTMLElement>('[role="tabpanel"]:not(.is-closed)')!;
  function open(index: number): void {
    tabs()[index].focus();
    tabs()[index].click();
    fixture.detectChanges();
  }
  function press(key: string): void {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    inProgress.set([]);
    hasFailedMarks.set(false);
    notesStatus.set('saved');
    tooLongBy.set(0);
    screen.set('desktop');
    failures.set(new Map());
    askedFor.set(null);
    TestBed.configureTestingModule({
      imports: [TableStage],
      providers: [
        { provide: CampaignFights, useValue: { inProgress, hasFailedMarks } },
        { provide: CampaignCountdowns, useValue: { failures } },
        { provide: ScreenLayout, useValue: { isPhone: computed(() => screen() === 'phone') } },
        { provide: GmNotes, useValue: { status: notesStatus, tooLongBy } },
        { provide: GmScreenContext, useValue: { campaignId: signal(7) } },
        // The campaign that a fight was asked for on, if any.
        { provide: LastFight, useValue: { requested: (campaignId: number) => campaignId === askedFor() ? 42 : null } },
      ],
    });
    TestBed.overrideComponent(TableStage, {
      remove: { imports: [GmNotesPanel, EncounterBuilderPanel] },
      add: { imports: [NotesStub, FightStub] },
    });
    render();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    element.remove();
  });

  function render(): void {
    element?.remove();
    fixture = TestBed.createComponent(TableStage);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.detectChanges();
  }

  it("opens on the fight when one of this campaign's was asked for elsewhere", () => {
    askedFor.set(7);
    render();

    expect(panel().id).toBe('stage-panel-fight');
  });

  it('does the same on a phone, whose last tab was another', () => {
    screen.set('phone');
    render();
    open(3);
    askedFor.set(7);
    render();

    expect(selected()).toBe('Fight');
    expect(panel().id).toBe('stage-panel-fight');
  });

  it('opens as usual when the fight asked for is of another campaign', () => {
    askedFor.set(8);
    render();

    expect(panel().id).toBe('stage-panel-notes');
  });

  it('starts with Notes, then Rules, and has Fight last', () => {
    expect(labels()).toEqual(['Notes', 'Rules', 'Fight']);
    expect(selected()).toBe('Notes');
    expect(panel().querySelector('textarea')).toBeTruthy();
    expect(panel().getAttribute('aria-labelledby')).toBe(tabs()[0].id);
    expect(tabs()[0].getAttribute('aria-controls')).toBe(panel().id);
  });

  it('lets a changed order of the tabs be reset', () => {
    const click = (name: string) => {
      Array.from(element.querySelectorAll('button')).find(each => (each.ariaLabel ?? each.textContent?.trim()) === name)!.click();
      fixture.detectChanges();
    };
    click('Reorder tabs');
    click('Move Fight earlier');
    click('Reset order');
    click('Done');

    expect(labels()).toEqual(['Notes', 'Rules', 'Fight']);
  });

  it('prints the notes, the rules or the fight, whichever tab is open', () => {
    const notes = panel();
    expect(notes.classList).toContain('print-this');

    open(1);
    expect(notes.classList).not.toContain('print-this');
    const rules = panel().querySelector('app-rules-reference')!;
    expect(rules.classList).toContain('print-this');

    open(2);
    const fight = panel();
    expect([rules.classList.contains('print-this'), fight.classList.contains('print-this')]).toEqual([false, true]);

    open(0);
    expect(Array.from(element.querySelectorAll('.print-this'))).toEqual([notes]);
  });

  it('loads a tab when it is first opened', () => {
    expect(element.querySelector('app-encounter-builder-panel')).toBeNull();

    open(2);
    expect(panel().querySelector('app-encounter-builder-panel')).toBeTruthy();
  });

  it('keeps what was typed in a tab when it is left', () => {
    open(2);
    const search = panel().querySelector('input')!;
    search.value = 'ford';
    open(0);
    expect(panel().querySelector('textarea')).toBeTruthy();
    expect(element.querySelector('input')).toBe(search);

    open(2);
    expect(panel().querySelector('input')?.value).toBe('ford');
  });

  it('keeps the notes on the page while another tab is open', () => {
    const notes = element.querySelector('textarea');
    open(2);

    expect(element.querySelector('textarea')).toBe(notes);
  });

  it('shows the mark while a fight is in progress', () => {
    inProgress.set([{} as EncounterRunResponse]);
    fixture.detectChanges();
    expect(labels()[2]).toBe('Fight, 1 in progress');

    inProgress.set([]);
    fixture.detectChanges();
    expect(labels()[2]).toBe('Fight');
  });

  it.each<NotesStatus>(['failed', 'changed'])('says on the tab that the notes are not saved when they are "%s"', status => {
    open(2);
    expect(announced()).toBe('');
    notesStatus.set(status);
    fixture.detectChanges();

    expect(labels()).toEqual(['Notes, not saved', 'Rules', 'Fight']);
    expect(announced()).toBe('Notes, not saved');
    open(0);
    expect(announced()).toBe('');
    notesStatus.set('saved');
    fixture.detectChanges();
    expect(labels()[0]).toBe('Notes');
  });

  it('says on the tab that the notes are too long to save', () => {
    tooLongBy.set(1);
    fixture.detectChanges();

    expect(labels()[0]).toBe('Notes, not saved');
  });

  it('says on the tab that marks in a fight are not saved', () => {
    inProgress.set([{} as EncounterRunResponse]);
    hasFailedMarks.set(true);
    fixture.detectChanges();

    expect(labels()[2]).toBe('Fight, 1 in progress, not saved');
  });

  it('keeps clicks and keys out of a closed tab', () => {
    const inert = () => Array.from(element.querySelectorAll<HTMLElement>('[role="tabpanel"]'), each => each.hasAttribute('inert'));
    expect(inert()).toEqual([false, true, true]);

    open(2);
    expect(inert()).toEqual([true, false, true]);
  });

  it('moves along the tabs with the keys, and is one stop for Tab', () => {
    expect(tabs().map(tab => tab.tabIndex)).toEqual([0, -1, -1]);
    tabs()[0].focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(tabs()[1]);
    expect(selected()).toBe('Notes');
    press('End');
    expect(document.activeElement).toBe(tabs()[2]);
    press('ArrowRight');
    expect(document.activeElement).toBe(tabs()[0]);
  });

  describe('in the GM\'s own order', () => {
    const press = (name: string) => {
      Array.from(element.querySelectorAll<HTMLElement>('app-stage-tabs button'))
        .find(button => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name)!
        .click();
      fixture.detectChanges();
    };

    it('opens again on the tab used last, in the order it was left in', () => {
      open(2);
      press('Reorder tabs');
      press('Move Fight earlier');
      render();

      expect(labels()).toEqual(['Notes', 'Fight', 'Rules']);
      expect(selected()).toBe('Fight');
      expect(panel().querySelector('app-encounter-builder-panel')).toBeTruthy();
    });

    it('opens on the first of them if no tab has been used', () => {
      localStorage.setItem('oh-sheet:gm-tabs-order', '["fight","notes","rules"]');
      localStorage.removeItem('oh-sheet:gm-tabs-last');
      render();

      expect(selected()).toBe('Fight');
    });

    it('moves only the tab: what is in the panels stays, and in its place', () => {
      open(2);
      const panels = () => Array.from(element.querySelectorAll('app-gm-notes-panel, app-encounter-builder-panel, [role="tabpanel"]'));
      const before = panels();

      press('Reorder tabs');
      press('Move Fight earlier');
      press('Move Notes later');
      press('Done');

      expect(panels().every((each, index) => each === before[index])).toBe(true);
      expect(selected()).toBe('Fight');
    });
  });

  describe('on a phone', () => {
    beforeEach(() => {
      screen.set('phone');
      render();
    });

    it('has the party and the countdowns as tabs too, and no panel of its own for them', () => {
      expect(labels()).toEqual(['Party', 'Rules', 'Notes', 'Countdowns', 'Fight']);
      expect(selected()).toBe('Party');
      expect(element.querySelector('[role="tabpanel"]:not(.is-closed)')).toBeNull();
    });

    it('says on the tab that a countdown is not saved', () => {
      failures.set(new Map([[1, 'Not saved.']]));
      fixture.detectChanges();

      expect(labels()[3]).toBe('Countdowns, not saved');
    });

    it('shows the last tab of a larger screen when a tab of its own is left behind', () => {
      open(4);
      open(3);
      screen.set('upright');
      fixture.detectChanges();

      expect(labels()).toEqual(['Notes', 'Rules', 'Fight']);
      expect(selected()).toBe('Fight');
    });

    it('is back on a tab of its own when the window is a phone again', () => {
      open(3);
      screen.set('upright');
      fixture.detectChanges();
      expect(selected()).toBe('Notes');

      screen.set('phone');
      fixture.detectChanges();
      expect(selected()).toBe('Countdowns');
    });

    it('stays on the tab that was opened while the window was larger', () => {
      screen.set('upright');
      fixture.detectChanges();
      open(2);
      screen.set('phone');
      fixture.detectChanges();

      expect(selected()).toBe('Fight, 1 in progress'.slice(0, 5));
    });

    it('moves the focus to the tab in sight when the one that had it is gone', async () => {
      tabs()[0].focus();
      screen.set('upright');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(tabs()[0]);
      expect(document.activeElement?.textContent).toBe('Notes');
    });

    it('looks up a rule in the Rules tab, however wide it is held', () => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(844);
      render();
      fixture.componentInstance.lookUp();
      fixture.detectChanges();

      expect(selected()).toBe('Rules');
      expect(element.querySelector('.stage__beside')).toBeNull();
    });
  });

  describe('when the room beside a tab goes, as when a tablet is turned', () => {
    let width = 980;
    let observers: ReturnType<typeof installResizeObserverStub>;
    const aside = () => element.querySelector<HTMLElement>('.stage__beside')!;
    const search = () => aside().querySelector<HTMLInputElement>('input[type="search"]')!;
    const notesPanel = () => element.querySelector('#stage-panel-notes')!;
    function turn(to: number): void {
      width = to;
      observers.triggerAll();
      fixture.detectChanges();
    }

    beforeEach(() => {
      width = 980;
      observers = installResizeObserverStub();
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.closest('.stage__beside') ? 440 : width;
      });
      render();
    });

    afterEach(() => observers.restore());

    it('keeps rules that were not being used, out of sight', () => {
      const before = aside();
      turn(600);
      expect(aside()).toBe(before);
      expect(aside().hasAttribute('inert')).toBe(true);
      expect(notesPanel().hasAttribute('inert')).toBe(false);

      turn(980);
      expect(aside().hasAttribute('inert')).toBe(false);
    });

    it('takes the fight out of reach under rules that lie over it', () => {
      open(2);
      press('/');
      turn(600);

      expect(aside().classList.contains('is-full')).toBe(true);
      expect(element.querySelector('#stage-panel-fight')!.hasAttribute('inert')).toBe(true);
    });

    it('lays a search over the tab, with what was typed, until the GM closes it', () => {
      search().value = 'cover';
      search().dispatchEvent(new Event('input'));
      turn(600);

      expect(aside().hasAttribute('inert')).toBe(false);
      expect(aside().classList.contains('is-full')).toBe(true);
      expect(notesPanel().hasAttribute('inert')).toBe(true);
      expect(search().value).toBe('cover');

      aside().querySelector<HTMLButtonElement>('[aria-label="Close rules"]')!.click();
      fixture.detectChanges();
      expect(aside()).toBeNull();
      expect(notesPanel().hasAttribute('inert')).toBe(false);
    });
  });

  describe('the rules', () => {
    const stage = () => fixture.componentInstance;
    const beside = () => element.querySelector<HTMLElement>('.stage__beside:not(.is-closed)');
    const topic = (from: Element) => from.querySelector('app-rules-topic h2')?.textContent;
    const search = (from: Element) => from.querySelector<HTMLInputElement>('input[type="search"]')!;
    const notes = () => element.querySelector('textarea')!;

    function setWidth(width: number): void {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.closest('.stage__beside') ? 440 : width;
      });
      render();
    }
    function type(query: string): void {
      const input = document.activeElement as HTMLInputElement;
      input.value = query;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }
    function run(act: () => void): void {
      act();
      fixture.detectChanges();
    }

    describe('with room beside a tab', () => {
      beforeEach(() => setWidth(980));

      it('are beside the notes at first, with the list, and not beside a fight', () => {
        expect(beside()!.querySelectorAll('.list__pin').length).toBe(4);
        expect(topic(beside()!)).toBeUndefined();
        open(2);
        expect(beside()).toBeNull();
      });

      it('open with "/" from every tab, at the search', () => {
        open(2);
        press('/');
        expect(document.activeElement).toBe(search(beside()!));

        open(1);
        press('/');
        expect(document.activeElement).toBe(search(panel()));
        expect(selected()).toBe('Rules');
      });

      it('stay closed while the GM types a slash', () => {
        open(2);
        panel().querySelector('input')!.focus();
        press('/');

        expect(beside()).toBeNull();
      });

      it('close with Escape after a look-up, which gives the focus back', () => {
        open(2);
        tabs()[2].focus();
        press('/');
        type('hidden');
        press('Enter');
        expect(topic(beside()!)).toBe('Conditions');
        press('Escape');

        expect(beside()).toBeNull();
        expect(document.activeElement).toBe(tabs()[2]);
      });

      it('give the focus to the open tab if the GM came from one that is closed now', () => {
        open(2);
        press('/');
        open(0);
        notes().focus();
        run(() => stage().lookUp());
        tabs()[2].click();
        fixture.detectChanges();
        run(() => beside()!.querySelector<HTMLElement>('[aria-label="Close rules"]')!.click());

        expect(document.activeElement).toBe(tabs()[2]);
      });

      it('go back on Escape also after a look-up in their own tab', () => {
        open(1);
        press('/');
        open(0);
        notes().focus();
        search(beside()!).focus();
        press('Escape');

        expect(document.activeElement).toBe(notes());
      });

      it('close the dice on a phone when a rule is looked up', () => {
        const dice = TestBed.inject(DiceRollerService);
        dice.isOpen.set(true);
        run(() => stage().lookUp());
        expect(dice.isOpen()).toBe(true);

        screen.set('phone');
        run(() => stage().lookUp());
        expect(dice.isOpen()).toBe(false);
      });

      it('stay as they are on Escape if they were open before', () => {
        tabs()[0].focus();
        press('/');
        type('stress');
        press('Enter');
        press('Escape');

        expect(document.activeElement).toBe(tabs()[0]);
        expect(topic(beside()!)).toBe('Stress');
        expect(search(beside()!).value).toBe('stress');
      });

      it('give the notes their cursor back', () => {
        notes().value = 'The keeper lies';
        notes().focus();
        notes().setSelectionRange(4, 10);
        run(() => stage().lookUp());
        expect(document.activeElement).toBe(search(beside()!));
        press('Escape');

        expect(document.activeElement).toBe(notes());
        expect([notes().selectionStart, notes().selectionEnd]).toEqual([4, 10]);
      });

      it('leave the cursor in the notes when a pinned topic opens beside them', () => {
        notes().focus();
        run(() => stage().openTopic('traits'));

        expect(topic(beside()!)).toBe('Character Traits');
        expect(document.activeElement).toBe(notes());
      });

      it('take the focus to a pinned topic that is opened with the keyboard', () => {
        tabs()[0].focus();
        run(() => stage().openTopic('rests'));

        expect(document.activeElement?.textContent).toBe('Short Rest & Long Rest');
      });

      it('open a pinned topic in their own tab if that is the open one', () => {
        open(1);
        run(() => stage().openTopic('rests'));

        expect(topic(panel())).toBe('Short Rest & Long Rest');
        expect(beside()).toBeNull();
      });

      it('are as the GM left them when a tab is opened again', () => {
        tabs()[0].focus();
        press('/');
        type('stress');
        const before = beside();
        open(2);
        press('/');
        type('hidden');
        open(0);

        expect(beside()).toBe(before);
        expect(search(beside()!).value).toBe('stress');
      });

      it('do not build the fight anew', () => {
        open(2);
        const fight = panel().querySelector('app-encounter-builder-panel');
        press('/');
        press('Escape');

        expect(panel().querySelector('app-encounter-builder-panel')).toBe(fight);
      });

      it('remember for each tab whether they are open', () => {
        run(() => beside()!.querySelector<HTMLElement>('[aria-label="Close rules"]')!.click());
        expect(beside()).toBeNull();
        open(2);
        press('/');
        render();

        expect(beside()).toBeNull();
        open(2);
        expect(beside()).toBeTruthy();
      });
    });

    describe('without room beside a tab', () => {
      beforeEach(() => setWidth(700));

      it('open in their own tab, and Escape goes back to where the GM was', () => {
        expect(beside()).toBeNull();
        notes().focus();
        run(() => stage().lookUp());
        expect(selected()).toBe('Rules');
        expect(document.activeElement).toBe(search(panel()));
        press('Escape');

        expect(selected()).toBe('Notes');
        expect(document.activeElement).toBe(notes());
      });

      it('stay open on Escape if the GM opened the tab', () => {
        open(1);
        search(panel()).focus();
        press('Escape');

        expect(selected()).toBe('Rules');
      });
    });
  });
});
