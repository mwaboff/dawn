import { Location, NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, model, output, signal } from '@angular/core';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/services/auth.service';
import { DiceRollerService } from '../../../../core/services/dice-roller.service';
import { JournalLive } from '../../../../shared/components/journal/journal-live.service';
import { JOURNAL_START, JournalWay } from '../../../../shared/components/journal/journal-place';
import { JournalCovers, JournalNotes, JournalView } from '../../../../shared/components/journal/journal-view/journal-view';
import { GameTable } from '../../../../shared/components/journal/table/game-table.service';
import { JournalTableNote } from '../../../../shared/models/journal-api.model';
import { EncounterRunResponse } from '../../../../shared/models/encounter-run-api.model';
import { JournalService } from '../../../../shared/services/journal.service';
import { ScreenKind, ScreenLayout } from '../../../../shared/services/screen-layout.service';
import { clickOnce } from '../../../../shared/testing/clicks';
import { fakeJournalLive } from '../../../../shared/testing/fake-journal-live';
import { FakeJournalServer } from '../../../../shared/testing/fake-journal-server';
import { gmJournalPage } from '../../../../shared/testing/journal-samples';
import { button } from '../../../../shared/testing/journal-screen';
import { installResizeObserverStub } from '../../../../shared/testing/resize-observer.stub';
import { CampaignCountdowns } from '../campaign-countdowns.service';
import { LastFight } from '../../../../shared/services/last-fight.service';
import { CampaignFights } from '../campaign-fights.service';
import { GmNotes, NotesStatus } from '../gm-notes.service';
import { GmScreenContext } from '../gm-screen-context.service';
import { GmFightPanel } from '../panels/gm-fight-panel/gm-fight-panel';
import { GmNotesPanel } from '../panels/gm-notes-panel/gm-notes-panel';
import { TableStage } from './table-stage';

@Component({ selector: 'app-gm-notes-panel', template: '<textarea></textarea>' })
class NotesStub {}

/** Open on the notes, as the Journal is beside its list. */
@Component({ selector: 'app-journal-view', imports: [NgTemplateOutlet], template: '<ng-container [ngTemplateOutlet]="notes().content" />' })
class JournalStub {
  readonly campaignId = input.required<number>();
  readonly source = input<unknown>();
  readonly notes = input.required<JournalNotes>();
  readonly covers = output<JournalCovers>();
  readonly way = model<JournalWay>(JOURNAL_START);
  readonly openPage = vi.fn();
}

@Component({ selector: 'app-gm-fight-panel', template: '<input />' })
class FightStub {}

describe('TableStage', () => {
  let fixture: ComponentFixture<TableStage>;
  let element: HTMLElement;
  const inProgress = signal<readonly EncounterRunResponse[]>([]);
  const hasFailedMarks = signal(false);
  const notesStatus = signal<NotesStatus>('saved');
  const tooLongBy = signal(0);
  const screen = signal<ScreenKind>('desktop');
  const text = signal('');
  const failures = signal(new Map<number, string>());
  const askedFor = signal<number | null>(null);
  const shown = signal<JournalTableNote | null>(null);
  const stopTable = vi.fn();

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

  beforeEach(async () => {
    localStorage.clear();
    inProgress.set([]);
    hasFailedMarks.set(false);
    notesStatus.set('saved');
    tooLongBy.set(0);
    text.set('');
    screen.set('desktop');
    failures.set(new Map());
    askedFor.set(null);
    shown.set(null);
    stopTable.mockReset();
    TestBed.configureTestingModule({
      imports: [TableStage],
      providers: [
        { provide: CampaignFights, useValue: { inProgress, hasFailedMarks } },
        { provide: CampaignCountdowns, useValue: { failures } },
        { provide: ScreenLayout, useValue: { kind: screen, isPhone: computed(() => screen() === 'phone') } },
        { provide: GmNotes, useValue: { status: notesStatus, tooLongBy, text } },
        { provide: GameTable, useValue: { shown, stop: stopTable, isStopping: signal(false), stopProblem: signal(null), lastAudiences: signal([]) } },
        { provide: GmScreenContext, useValue: { campaignId: signal(7) } },
        // The campaign that a fight was asked for on, if any.
        { provide: LastFight, useValue: { requested: (campaignId: number) => campaignId === askedFor() ? 42 : null } },
      ],
    });
    TestBed.overrideComponent(TableStage, {
      remove: { imports: [GmNotesPanel, GmFightPanel, JournalView] },
      add: { imports: [NotesStub, FightStub, JournalStub] },
    });
    await TestBed.compileComponents();
    await render();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    element.remove();
  });

  async function render(startTab?: string): Promise<void> {
    element?.remove();
    // As if the page had not been open here before.
    TestBed.inject(Location).replaceState('/');
    fixture = TestBed.createComponent(TableStage);
    fixture.componentRef.setInput('startTab', startTab);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.detectChanges();
    // The Journal's own code loads later.
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const journal = () => fixture.debugElement.query(By.directive(JournalStub)).componentInstance as JournalStub;

  it("opens on the fight when one of this campaign's was asked for elsewhere", async () => {
    askedFor.set(7);
    await render();

    expect(panel().id).toBe('stage-panel-fight');
  });

  it('does the same on a phone, whose last tab was another', async () => {
    screen.set('phone');
    await render();
    open(3);
    askedFor.set(7);
    await render();

    expect(selected()).toBe('Fight');
    expect(panel().id).toBe('stage-panel-fight');
  });

  it('opens on the Journal when the address asks for it, whatever was open last', async () => {
    open(2);
    askedFor.set(7);
    await render('journal');

    expect(panel().id).toBe('stage-panel-journal');
  });

  it('opens on the Journal where the notes were the last tab, in the order they were in', async () => {
    localStorage.setItem('oh-sheet:gm-tabs-order', '["rules","notes","fight"]');
    localStorage.setItem('oh-sheet:gm-tabs-last', '["notes"]');
    await render();

    expect(labels()).toEqual(['Rules', 'Journal', 'Fight']);
    expect(selected()).toBe('Journal');
  });

  describe('what is on the table', () => {
    const strip = () => element.querySelector('app-journal-table-strip .strip');
    beforeEach(() => {
      // Long before any click here.
      vi.spyOn(performance, 'now').mockReturnValue(-1e9);
      shown.set({ pageId: 'silas', kind: 'PERSON', title: 'Silas', since: '1' });
      fixture.detectChanges();
    });

    it('stands beside the tabs, whichever is open, and can be stopped', () => {
      open(2);
      expect(strip()!.textContent).toContain('Silas');
      clickOnce(element.querySelector('.stop')!);

      expect(stopTable).toHaveBeenCalledWith(7);
    });

    it('opens in the Journal', () => {
      open(2);
      element.querySelector<HTMLElement>('app-journal-table-strip .open')!.click();
      fixture.detectChanges();

      expect(selected()).toBe('Journal');
      expect(journal().openPage).toHaveBeenCalledExactlyOnceWith('silas');
    });

    it('is open in a Journal that wasn’t loaded before, with a way back to its start', async () => {
      askedFor.set(7);
      await render();
      element.querySelector<HTMLElement>('app-journal-table-strip .open')!.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(selected()).toBe('Journal');
      expect(journal().way()).toEqual({ at: { kind: 'page', pageId: 'silas' }, trail: [{ kind: 'start' }] });
    });

    it('is only a mark on a phone, after a problem', () => {
      screen.set('phone');
      fixture.detectChanges();
      const tab = () => tabs().find(({ textContent }) => textContent!.includes('Journal'))!.textContent;
      expect(strip()).toBeNull();
      expect(tab()).toContain('on the table');

      notesStatus.set('failed');
      fixture.detectChanges();
      expect(tab()).not.toContain('on the table');
    });
  });

  it('tells the Journal about the notes that are its host\'s', () => {
    expect(journal().notes().isEmpty).toBe(true);
    expect(journal().notes().mark).toBeUndefined();
    text.set('Open on the bridge');
    notesStatus.set('failed');
    fixture.detectChanges();

    expect(journal().notes().isEmpty).toBe(false);
    expect(journal().notes().mark).toBe('Not saved');
  });

  it('has the notes also where the rest of the Journal cannot be loaded', async () => {
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Error);

    expect(panel().querySelector('app-journal-view')).toBeNull();
    expect(panel().querySelector('textarea')).not.toBeNull();
  });

  it('opens as usual when the fight asked for is of another campaign', async () => {
    askedFor.set(8);
    await render();

    expect(panel().id).toBe('stage-panel-journal');
  });

  it('starts with the Journal, then Rules, and has Fight last', () => {
    expect(labels()).toEqual(['Journal', 'Rules', 'Fight']);
    expect(selected()).toBe('Journal');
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

    expect(labels()).toEqual(['Journal', 'Rules', 'Fight']);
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
    expect(element.querySelector('app-gm-fight-panel')).toBeNull();

    open(2);
    expect(panel().querySelector('app-gm-fight-panel')).toBeTruthy();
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

    expect(labels()).toEqual(['Journal, not saved', 'Rules', 'Fight']);
    expect(announced()).toBe('Journal, not saved');
    open(0);
    expect(announced()).toBe('');
    notesStatus.set('saved');
    fixture.detectChanges();
    expect(labels()[0]).toBe('Journal');
  });

  it('says on the tab that the notes are too long to save', () => {
    tooLongBy.set(1);
    fixture.detectChanges();

    expect(labels()[0]).toBe('Journal, not saved');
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
    expect(selected()).toBe('Journal');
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

    it('opens again on the tab used last, in the order it was left in', async () => {
      open(2);
      press('Reorder tabs');
      press('Move Fight earlier');
      await render();

      expect(labels()).toEqual(['Journal', 'Fight', 'Rules']);
      expect(selected()).toBe('Fight');
      expect(panel().querySelector('app-gm-fight-panel')).toBeTruthy();
    });

    it('opens on the first of them if no tab has been used', async () => {
      localStorage.setItem('oh-sheet:gm-tabs-order', '["fight","journal","rules"]');
      localStorage.removeItem('oh-sheet:gm-tabs-last');
      await render();

      expect(selected()).toBe('Fight');
    });

    it('moves only the tab: what is in the panels stays, and in its place', () => {
      open(2);
      const panels = () => Array.from(element.querySelectorAll('app-gm-notes-panel, app-gm-fight-panel, [role="tabpanel"]'));
      const before = panels();

      press('Reorder tabs');
      press('Move Fight earlier');
      press('Move Journal later');
      press('Done');

      expect(panels().every((each, index) => each === before[index])).toBe(true);
      expect(selected()).toBe('Fight');
    });
  });

  it('keeps a second tap from what moves on a tablet when the party gives the Journal room', () => {
    screen.set('upright');
    open(0);
    expect(element.classList).not.toContain('is-settling');

    open(1);
    expect(element.classList).toContain('is-settling');
  });

  describe('on a phone', () => {
    beforeEach(async () => {
      screen.set('phone');
      await render();
    });

    it('covers the rows above, and the tabs, as long as what is open needs that and is in sight', async () => {
      const covered = () => ['is-covering', 'is-without-tabs'].map(name => element.classList.contains(name));
      open(2);
      await fixture.whenStable();
      expect(covered()).toEqual([false, false]);
      journal().covers.emit('top');
      fixture.detectChanges();
      expect(covered()).toEqual([true, false]);

      open(0);
      expect(covered()).toEqual([false, false]);
      open(1);
      expect(covered()).toEqual([true, false]);
      open(2);
      journal().covers.emit('all');
      fixture.detectChanges();
      expect(covered()).toEqual([true, true]);

      screen.set('desktop');
      fixture.detectChanges();
      expect(covered()).toEqual([false, false]);
    });

    it('keeps a second tap from what comes back, for a moment', async () => {
      const isSettling = () => element.classList.contains('is-settling');
      open(2);
      await fixture.whenStable();
      vi.useFakeTimers();
      try {
        journal().covers.emit('all');
        fixture.detectChanges();
        expect(isSettling()).toBe(false);
        journal().covers.emit('top');
        fixture.detectChanges();
        expect(isSettling()).toBe(true);
        vi.advanceTimersByTime(300);
        journal().covers.emit('none');
        vi.advanceTimersByTime(300);
        fixture.detectChanges();
        expect(isSettling()).toBe(true);
        vi.advanceTimersByTime(100);
        fixture.detectChanges();
        expect(isSettling()).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('has the party and the countdowns as tabs too, and no panel of its own for them', () => {
      expect(labels()).toEqual(['Party', 'Rules', 'Journal', 'Countdowns', 'Fight']);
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

      expect(labels()).toEqual(['Journal', 'Rules', 'Fight']);
      expect(selected()).toBe('Fight');
    });

    it('is back on a tab of its own when the window is a phone again', () => {
      open(3);
      screen.set('upright');
      fixture.detectChanges();
      expect(selected()).toBe('Journal');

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
      expect(document.activeElement?.textContent).toBe('Journal');
    });

    it('looks up a rule in the Rules tab, however wide it is held', async () => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(844);
      await render();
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
    const notesPanel = () => element.querySelector('#stage-panel-journal')!;
    function turn(to: number): void {
      width = to;
      observers.triggerAll();
      fixture.detectChanges();
    }

    beforeEach(async () => {
      localStorage.setItem('oh-sheet:rules-beside', '["journal"]');
      width = 980;
      observers = installResizeObserverStub();
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.closest('.stage__beside') ? 440 : width;
      });
      await render();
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

    it('lays a search over the tab, with what was typed, until the GM closes it', async () => {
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

    async function setWidth(width: number): Promise<void> {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.closest('.stage__beside') ? 440 : width;
      });
      await render();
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
      beforeEach(async () => {
        localStorage.setItem('oh-sheet:rules-beside', '["journal"]');
        await setWidth(980);
      });

      it.each([null, '["notes"]'])('leave the Journal all the room until the GM looks up a rule, also if they stood beside the notes: %s', async saved => {
        if (saved) localStorage.setItem('oh-sheet:rules-beside', saved);
        else localStorage.removeItem('oh-sheet:rules-beside');
        await render();
        expect(beside()).toBeNull();

        press('/');
        expect(beside()!.querySelectorAll('.list__pin').length).toBe(4);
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
        const fight = panel().querySelector('app-gm-fight-panel');
        press('/');
        press('Escape');

        expect(panel().querySelector('app-gm-fight-panel')).toBe(fight);
      });

      it('remember for each tab whether they are open', async () => {
        run(() => beside()!.querySelector<HTMLElement>('[aria-label="Close rules"]')!.click());
        expect(beside()).toBeNull();
        open(2);
        press('/');
        await render();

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

        expect(selected()).toBe('Journal');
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

describe('TableStage with the Journal itself', () => {
  let fixture: ComponentFixture<TableStage>;
  let element: HTMLElement;

  const main = () => element.querySelector<HTMLElement>('.main')!;
  async function press(name: string): Promise<void> {
    button(name, element).click();
    await fixture.whenStable();
  }
  async function render(): Promise<void> {
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(TableStage);
    element = fixture.nativeElement;
    document.body.append(element);
    // Its code loads later.
    await vi.waitFor(() => expect(main()).not.toBeNull());
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    const live = fakeJournalLive();
    const server = new FakeJournalServer();
    server.table = { pageId: 'silas', kind: 'PERSON', title: 'Silas', since: '1' };
    live.hear({ table: server.table });
    server.pages.set('inn', gmJournalPage('inn', { title: 'The inn', kind: 'PLACE' }));
    server.pages.set('silas', gmJournalPage('silas', { title: 'Silas' }));
    // Of the Journal beside the rules, or on a tablet: one thing at a time.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600);
    TestBed.configureTestingModule({
      imports: [TableStage],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user: signal({ id: 3 }) } },
        { provide: CampaignFights, useValue: { inProgress: signal([]), hasFailedMarks: signal(false) } },
        { provide: CampaignCountdowns, useValue: { failures: signal(new Map()) } },
        { provide: GmNotes, useValue: { status: signal('saved'), tooLongBy: signal(0), text: signal('') } },
        { provide: GmScreenContext, useValue: { campaignId: signal(7) } },
        { provide: LastFight, useValue: { requested: () => null } },
        { provide: JournalService, useValue: server },
        { provide: JournalLive, useValue: live },
        GameTable,
      ],
    });
    TestBed.overrideComponent(TableStage, { remove: { imports: [GmNotesPanel, GmFightPanel] }, add: { imports: [NotesStub, FightStub] } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    element.remove();
  });

  it('leads from what is on the table back to the line where the GM was', async () => {
    await render();
    await press('Places');
    await press('The inn');
    main().scrollTop = 300;
    await press('On the table: Silas. Open it');
    expect(main().textContent).toContain('Text of silas');
    expect(main().scrollTop).toBe(0);

    // It is open already, so nothing happens.
    main().scrollTop = 100;
    await press('On the table: Silas. Open it');
    expect(main().scrollTop).toBe(100);

    await press('Back to The inn');
    expect(main().textContent).toContain('Text of inn');
    expect(main().scrollTop).toBe(300);
  });

  it('leads there also from the editor', async () => {
    await render();
    await press('Places');
    await press('The inn');
    main().scrollTop = 300;
    await press('Edit');
    expect(main()).toBeNull();
    await press('On the table: Silas. Open it');

    await press('Back to The inn');
    expect(main().scrollTop).toBe(300);
  });

  it('leads from there back to the search', async () => {
    await render();
    const field = element.querySelector<HTMLInputElement>('app-journal-search input')!;
    field.value = 'inn';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await press('On the table: Silas. Open it');

    await press('Back to Search');
    expect(element.querySelector<HTMLInputElement>('app-journal-search input')!.value).toBe('inn');
  });
});
