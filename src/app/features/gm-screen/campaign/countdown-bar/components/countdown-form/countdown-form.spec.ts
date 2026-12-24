import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CountdownResponse } from '../../../../../../shared/models/countdown-api.model';
import { CampaignCountdowns } from '../../../campaign-countdowns.service';
import { GmScreenContext } from '../../../gm-screen-context.service';
import { CountdownForm } from './countdown-form';

const RITUAL: CountdownResponse = {
  id: 1, campaignId: 7, name: 'The ritual completes', type: 'CONSEQUENCE', loopBehavior: 'LOOP', startingValue: 8,
  currentValue: 3, displayOrder: 0, note: 'The gate opens', createdAt: '', lastModifiedAt: '',
};

describe('CountdownForm', () => {
  let fixture: ComponentFixture<CountdownForm>;
  let element: HTMLElement;
  let answer: Subject<CountdownResponse>;
  const tracker = { add: vi.fn(), edit: vi.fn(), reload: vi.fn() };
  const saved = vi.fn();

  function setUp(countdown?: CountdownResponse): void {
    fixture = TestBed.createComponent(CountdownForm);
    fixture.componentRef.setInput('countdown', countdown);
    fixture.componentInstance.saved.subscribe(saved);
    element = fixture.nativeElement;
    fixture.detectChanges();
  }
  const field = (id: string) => element.querySelector<HTMLInputElement>(`#${id}`)!;
  const errors = () => Array.from(element.querySelectorAll('.form-error'), error => error.textContent?.trim());
  function fill(id: string, value: string): void {
    field(id).value = value;
    field(id).dispatchEvent(new Event('input'));
  }
  function submit(): void {
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    answer = new Subject();
    tracker.add.mockReturnValue(answer);
    tracker.edit.mockReturnValue(answer);
    TestBed.configureTestingModule({
      imports: [CountdownForm],
      providers: [
        { provide: CampaignCountdowns, useValue: tracker },
        { provide: GmScreenContext, useValue: { campaignId: signal(7) } },
      ],
    });
  });

  it('adds a countdown, with what happens at zero', () => {
    setUp();
    fill('cd-name', 'Reinforcements');
    fill('cd-start', '6');
    fill('cd-note', 'Four guards arrive');
    submit();

    expect(tracker.add).toHaveBeenCalledWith({
      campaignId: 7, name: 'Reinforcements', startingValue: 6, type: 'STANDARD', loopBehavior: 'NONE', note: 'Four guards arrive',
    });
    expect(saved).not.toHaveBeenCalled();
    expect(element.querySelector('[role="status"]')?.textContent).toContain('stays open until the server has answered');
    answer.next(RITUAL);
    expect(saved).toHaveBeenCalledOnce();
  });

  it('edits a countdown, starting from what it is now', () => {
    setUp(RITUAL);
    expect(field('cd-note').value).toBe('The gate opens');
    fill('cd-name', 'The ritual fails');
    submit();

    expect(tracker.edit).toHaveBeenCalledWith(1, {
      name: 'The ritual fails', startingValue: 8, type: 'CONSEQUENCE', loopBehavior: 'LOOP', note: 'The gate opens',
    });
  });

  it('offers 1 as the start of a countdown that has run out', () => {
    setUp({ ...RITUAL, startingValue: 0, currentValue: 0 });

    expect(field('cd-start').value).toBe('1');
  });

  it.each([
    { id: 'cd-name', value: '   ', error: 'Give the countdown a name.' },
    { id: 'cd-start', value: '0', error: 'Enter a number from 1 to 99.' },
    { id: 'cd-start', value: '', error: 'Enter a number from 1 to 99.' },
  ])('says what is wrong with "$value" in $id', ({ id, value, error }) => {
    setUp(RITUAL);
    fill(id, value);
    submit();

    expect(tracker.edit).not.toHaveBeenCalled();
    expect(errors()).toEqual([error]);
  });

  it.each([
    { countdown: undefined, text: 'Not added. Check the list, then try again.' },
    { countdown: RITUAL, text: 'Not saved. Your changes are still here, so try again.' },
  ])('keeps what was typed when it fails: $text', ({ countdown, text }) => {
    setUp(countdown);
    fill('cd-name', 'Typed');
    submit();
    answer.error(new Error('offline'));
    fixture.detectChanges();

    expect(errors()).toEqual([text]);
    expect(field('cd-name').value).toBe('Typed');
    expect(tracker.reload).toHaveBeenCalledOnce();
    submit();
    expect(countdown ? tracker.edit : tracker.add).toHaveBeenCalledTimes(2);
  });

  it('sends it once, also after a second Enter', () => {
    setUp(RITUAL);
    submit();
    submit();

    expect(tracker.edit).toHaveBeenCalledOnce();
  });
});
