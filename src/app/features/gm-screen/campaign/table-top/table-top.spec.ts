import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignResponse } from '../../../../shared/models/campaign-api.model';
import { CountdownResponse } from '../../../../shared/models/countdown-api.model';
import { CampaignCountdowns } from '../campaign-countdowns.service';
import { CampaignFights } from '../campaign-fights.service';
import { CampaignLive, LiveConnection } from '../campaign-live.service';
import { GmScreenContext } from '../gm-screen-context.service';
import { TableTop } from './table-top';

describe('TableTop', () => {
  let fixture: ComponentFixture<TableTop>;
  let element: HTMLElement;
  const connection = signal<LiveConnection>('live');

  const message = () => element.querySelector('.top__messages [role="alert"]')?.textContent;
  const news = () => element.querySelector('.top__messages [role="status"]')?.textContent;
  const button = (label: string) => Array.from(element.querySelectorAll('button')).find(({ textContent, ariaLabel }) => [textContent?.trim(), ariaLabel].includes(label))!;

  beforeEach(() => {
    connection.set('live');
    TestBed.configureTestingModule({
      imports: [TableTop],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(), GmScreenContext, CampaignCountdowns, CampaignFights,
        { provide: CampaignLive, useValue: { connection, lastChecked: signal(0), checkingNow: signal(false), checkNow: vi.fn() } },
      ],
    });
    TestBed.inject(GmScreenContext).setCampaign({ id: 7, name: 'The Hollow Road', fear: 3 } as CampaignResponse);
    fixture = TestBed.createComponent(TableTop);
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
