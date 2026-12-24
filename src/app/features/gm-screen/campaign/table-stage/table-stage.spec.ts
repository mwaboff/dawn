import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { EncounterRunResponse } from '../../../../shared/models/encounter-run-api.model';
import { CampaignFights } from '../campaign-fights.service';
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

  const tabs = () => Array.from(element.querySelectorAll<HTMLElement>('[role="tab"]'));
  const labels = () => tabs().map(tab => tab.textContent);
  const selected = () => tabs().find(tab => tab.ariaSelected === 'true')?.textContent;
  /** The panel in sight, found the way a screen reader finds its name. */
  const panel = () => element.querySelector<HTMLElement>('[role="tabpanel"]:not(.is-closed)')!;
  function open(index: number): void {
    tabs()[index].click();
    fixture.detectChanges();
  }
  function press(key: string): void {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    fixture.detectChanges();
  }

  beforeEach(() => {
    inProgress.set([]);
    TestBed.configureTestingModule({ imports: [TableStage], providers: [{ provide: CampaignFights, useValue: { inProgress } }] });
    TestBed.overrideComponent(TableStage, {
      remove: { imports: [GmNotesPanel, EncounterBuilderPanel] },
      add: { imports: [NotesStub, FightStub] },
    });
    fixture = TestBed.createComponent(TableStage);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.detectChanges();
  });

  it('starts with Notes, and has Fight last', () => {
    expect(labels()).toEqual(['Notes', 'Fight']);
    expect(selected()).toBe('Notes');
    expect(panel().querySelector('textarea')).toBeTruthy();
    expect(panel().getAttribute('aria-labelledby')).toBe(tabs()[0].id);
    expect(tabs()[0].getAttribute('aria-controls')).toBe(panel().id);
  });

  it('loads a tab when it is first opened', () => {
    expect(element.querySelector('app-encounter-builder-panel')).toBeNull();

    open(1);
    expect(panel().querySelector('app-encounter-builder-panel')).toBeTruthy();
  });

  it('keeps what was typed in a tab when it is left', () => {
    open(1);
    const search = panel().querySelector('input')!;
    search.value = 'ford';
    open(0);
    expect(panel().querySelector('textarea')).toBeTruthy();
    expect(element.querySelector('input')).toBe(search);

    open(1);
    expect(panel().querySelector('input')?.value).toBe('ford');
  });

  it('keeps the notes on the page while another tab is open', () => {
    const notes = element.querySelector('textarea');
    open(1);

    expect(element.querySelector('textarea')).toBe(notes);
  });

  it('shows the mark while a fight is in progress', () => {
    inProgress.set([{} as EncounterRunResponse]);
    fixture.detectChanges();
    expect(labels()[1]).toBe('Fight, 1 in progress');

    inProgress.set([]);
    fixture.detectChanges();
    expect(labels()[1]).toBe('Fight');
  });

  it('moves along the tabs with the keys, and is one stop for Tab', () => {
    expect(tabs().map(tab => tab.tabIndex)).toEqual([0, -1]);
    tabs()[0].focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(tabs()[1]);
    expect(selected()).toBe('Notes');
    press('ArrowRight');
    expect(document.activeElement).toBe(tabs()[0]);
    press('End');
    expect(document.activeElement).toBe(tabs()[1]);
  });
});
