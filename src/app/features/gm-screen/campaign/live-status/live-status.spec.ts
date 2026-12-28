import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignCountdowns } from '../campaign-countdowns.service';
import { CampaignFights } from '../campaign-fights.service';
import { CampaignLive, LiveConnection } from '../campaign-live.service';
import { LiveStatus } from './live-status';

describe('LiveStatus', () => {
  let fixture: ComponentFixture<LiveStatus>;
  let element: HTMLElement;
  let live: ReturnType<typeof liveStub>;
  const reloadCountdowns = vi.fn();
  const reloadFights = vi.fn();

  function liveStub() {
    return {
      connection: signal<LiveConnection>('live'),
      lastChecked: signal(Date.now()),
      checkingNow: signal(false),
      checkNow: vi.fn(),
    };
  }
  const age = () => element.querySelector('.live-status__age')?.textContent;
  const announced = () => element.querySelector('[role="status"]')?.textContent;
  const button = () => element.querySelector('button')!;
  function wait(ms: number): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    live = liveStub();
    TestBed.configureTestingModule({ imports: [LiveStatus], providers: [
      { provide: CampaignLive, useValue: live },
      { provide: CampaignCountdowns, useValue: { reload: reloadCountdowns } },
      { provide: CampaignFights, useValue: { reload: reloadFights } },
    ] });
    fixture = TestBed.createComponent(LiveStatus);
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  it('says nothing until the last check is more than 30 seconds ago', () => {
    expect(button()).toBeNull();
    wait(30_000);
    expect(age()).toBeUndefined();
    wait(1_000);
    expect(age()).toBe('Fear and party: 31 s ago');

    live.lastChecked.set(Date.now());
    fixture.detectChanges();
    expect(age()).toBeUndefined();
    expect(element.classList).toContain('is-quiet');
  });

  it('stays while its button has the focus, and goes with that', () => {
    document.body.append(element);
    wait(31_000);
    button().focus();
    live.lastChecked.set(Date.now());
    fixture.detectChanges();
    expect(age()).toBe('Fear and party: 0 s ago');

    button().blur();
    fixture.detectChanges();
    expect(button()).toBeNull();
    element.remove();
  });

  it.each([[59_000, '59 s'], [60_000, '1 min'], [3_599_000, '59 min'], [7_200_000, '2 h']])('after %i ms says %s', (ms, text) => {
    wait(ms);

    expect(age()).toBe(`Fear and party: ${text} ago`);
  });

  it('says how old the numbers are when checks fail', () => {
    live.connection.set('failing');
    wait(12_000);

    expect(age()).toBe('Not updating, 12 s old');
    expect(announced()).toBe('Not updating. Trying again by itself.');
  });

  it('does not read out the time', () => {
    wait(31_000);

    expect(announced()).toBe('');
    expect(element.querySelector('.live-status__age')?.closest('[role], [aria-live]')).toBeNull();
  });

  it('checks when asked, and keeps the button usable meanwhile', () => {
    wait(31_000);
    button().click();
    live.checkingNow.set(true);
    fixture.detectChanges();
    expect(live.checkNow).toHaveBeenCalledOnce();
    expect(reloadCountdowns).toHaveBeenCalledOnce();
    expect(reloadFights).toHaveBeenCalledOnce();
    expect(announced()).toBe('Checking');
    expect(button().disabled).toBe(false);

    live.checkingNow.set(false);
    fixture.detectChanges();
    expect(announced()).toBe('Up to date');
  });
});
