import { BreakpointObserver } from '@angular/cdk/layout';
import { computed, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DiceRollerService } from '../../../../core/services/dice-roller.service';
import { CampaignResponse } from '../../../../shared/models/campaign-api.model';
import { CountdownResponse } from '../../../../shared/models/countdown-api.model';
import { FearSharing } from '../../../../shared/components/journal/table/fear-sharing';
import { ScreenKind, ScreenLayout } from '../../../../shared/services/screen-layout.service';
import { CampaignCountdowns } from '../campaign-countdowns.service';
import { CampaignFights } from '../campaign-fights.service';
import { CampaignLive, LiveConnection } from '../campaign-live.service';
import { GmScreenContext } from '../gm-screen-context.service';
import { TableTop } from './table-top';

describe('TableTop', () => {
  let fixture: ComponentFixture<TableTop>;
  let element: HTMLElement;
  const connection = signal<LiveConnection>('live');
  const screen = signal<ScreenKind>('desktop');

  const message = () => element.querySelector('.top__messages [role="alert"]')?.textContent;
  const news = () => element.querySelector('.top__messages [role="status"]')?.textContent;
  const button = (label: string) => Array.from(element.querySelectorAll('button')).find(({ textContent, ariaLabel }) => [textContent?.trim(), ariaLabel].includes(label))!;

  beforeEach(() => {
    connection.set('live');
    screen.set('desktop');
    TestBed.configureTestingModule({
      imports: [TableTop],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(), GmScreenContext, CampaignCountdowns, CampaignFights,
        { provide: ScreenLayout, useValue: { kind: screen, isPhone: computed(() => screen() === 'phone') } },
        { provide: FearSharing, useValue: { isShared: signal(false), isNotKnown: signal(false) } },
        { provide: CampaignLive, useValue: { connection, lastChecked: signal(0), checkingNow: signal(false), checkNow: vi.fn() } },
      ],
    });
    TestBed.inject(GmScreenContext).setCampaign({ id: 7, name: 'The Hollow Road', fear: 3 } as CampaignResponse);
    fixture = TestBed.createComponent(TableTop);
    fixture.componentRef.setInput('openTab', 'journal');
    element = fixture.nativeElement;
    document.body.append(element);
    TestBed.inject(CampaignCountdowns).countdowns.set([
      { id: 1, name: 'Ritual', loopBehavior: 'NONE', type: 'STANDARD', startingValue: 4, currentValue: 1 } as CountdownResponse,
    ]);
    fixture.detectChanges();
  });

  it('says that a countdown reached zero until the GM has seen it, and goes to its chip', () => {
    button('Tick Ritual down by 1').click();
    fixture.detectChanges();
    expect(news()).toBe('Ritual reached zero.');

    button('OK').click();
    fixture.detectChanges();
    expect(news()).toBe('');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Ritual, 0 left');
  });

  it('has room for one message: a countdown first, then that the page stopped', () => {
    connection.set('gone');
    fixture.detectChanges();
    expect(message()).toContain('This campaign no longer exists');

    button('Tick Ritual down by 1').click();
    fixture.detectChanges();
    expect(news()).toBe('Ritual reached zero.');
    expect(message()).toBeUndefined();
    expect(element.querySelector('.live-status__age')?.textContent).toContain('Not updating');

    button('OK').click();
    fixture.detectChanges();
    expect(message()).toContain('This campaign no longer exists');
  });

  it('shows how current the page is beside Fear only where the party has no heading for it', () => {
    const status = () => element.querySelector('app-live-status');
    expect(status()).toBeTruthy();

    for (const kind of ['upright', 'phone'] as const) {
      screen.set(kind);
      fixture.detectChanges();
      expect(status()).toBeNull();
    }
    screen.set('sideways');
    fixture.detectChanges();
    expect(status()).toBeTruthy();
  });

  it("closes the dice for a countdown's window where they would lie over it", () => {
    const dice = TestBed.inject(DiceRollerService);
    const add = () => element.querySelector<HTMLButtonElement>('.countdowns__add')!.click();
    dice.isOpen.set(true);
    add();
    expect(dice.isOpen()).toBe(true);
    add();

    fixture.componentRef.setInput('openTab', 'rules');
    fixture.detectChanges();
    add();
    expect(dice.isOpen()).toBe(false);
    add();

    fixture.componentRef.setInput('openTab', 'journal');
    vi.spyOn(TestBed.inject(BreakpointObserver), 'isMatched').mockReturnValue(true);
    dice.isOpen.set(true);
    fixture.detectChanges();
    add();
    expect(dice.isOpen()).toBe(false);
  });

  describe('on a phone', () => {
    beforeEach(() => {
      screen.set('phone');
      fixture.detectChanges();
    });

    it('keeps the way back in every state, and says what happened in few words', () => {
      for (const [state, words] of [
        ['failing', 'Not updating. Trying again.'],
        ['signedOut', 'Signed out. Sign in in another tab.'],
        ['notGameMaster', 'No longer a GM here. Not updating.'],
        ['gone', 'Campaign gone. Not updating.'],
      ] as const) {
        connection.set(state);
        fixture.detectChanges();
        expect(message()?.trim()).toBe(words);
        expect(element.querySelector('a[aria-label="Back to campaign"]')).toBeTruthy();
      }
    });

    it('leaves a lost connection to the line beside Fear on a larger screen', () => {
      screen.set('desktop');
      connection.set('failing');
      fixture.detectChanges();

      expect(message()).toBeUndefined();
    });

    it('has no button to look up a rule, which has a tab', () => {
      expect(button('Look up a rule /')).toBeUndefined();
    });

    it('puts the focus on "Reorder tabs" after OK if the countdowns are not in sight', async () => {
      TestBed.inject(CampaignCountdowns).change(1, -1);
      fixture.detectChanges();
      button('OK').click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(button('Reorder tabs'));
    });
  });

  it('asks for the rules, and leaves the focus where it is on a click', () => {
    const lookUp = vi.fn();
    fixture.componentInstance.lookUp.subscribe(lookUp);
    const rules = button('Look up a rule /');
    const mouseDown = new MouseEvent('mousedown', { cancelable: true });
    rules.dispatchEvent(mouseDown);
    rules.click();

    expect(mouseDown.defaultPrevented).toBe(true);
    expect(lookUp).toHaveBeenCalledOnce();
  });

  it('opens the dice from its own button, which gets the keyboard back', () => {
    expect(element.querySelector('.ts-fab')).toBeNull();
    button('Dice').click();
    fixture.detectChanges();
    expect(element.querySelector('#dice-roller-menu')).toBeTruthy();

    button('Close dice roller').click();
    fixture.detectChanges();
    expect(element.querySelector('#dice-roller-menu')).toBeNull();
    expect(document.activeElement).toBe(button('Dice'));
  });
});
