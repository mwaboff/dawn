import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';

import { EncounterRunAdversaryResponse } from '../../../../../../models/encounter-run-api.model';
import { buildMinions, buildRunAdversary } from '../../../../../../testing/build-fight';
import { rosterOf } from '../../../../roster';
import { RunNote } from './run-note';

function show(...adversaries: EncounterRunAdversaryResponse[]) {
  const fixture = TestBed.createComponent(RunNote);
  fixture.componentRef.setInput('entry', rosterOf(adversaries)[0]);
  fixture.detectChanges();
  return fixture;
}

describe('RunNote', () => {
  it('says how much room is left only when it is nearly full', () => {
    expect(show(buildRunAdversary({ note: 'x'.repeat(1799) })).nativeElement.textContent).not.toContain('characters');
    expect(show(buildRunAdversary({ note: 'x'.repeat(1800) })).nativeElement.textContent).toContain('1800 of 2000 characters');
  });

  it('shows what was written on the other Minions of the kind', () => {
    const [first, second] = buildMinions(1, 2);
    const page: HTMLElement = show({ ...first, note: 'Asleep' }, { ...second, note: 'Has the key' }).nativeElement;

    expect(page.querySelector('textarea')!.value).toBe('Asleep');
    expect(page.querySelector('.note__other')!.textContent).toBe('Has the key');
  });

  it('says beside the box that it was not saved, and can be tried again', () => {
    const fixture = show(buildRunAdversary({ note: 'Limping' }));
    const retried = vi.fn();
    fixture.componentInstance.retrySave.subscribe(retried);
    fixture.componentRef.setInput('isNotSaved', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe('Not saved');
    fixture.nativeElement.querySelector('.save-problem__retry').click();
    expect(retried).toHaveBeenCalled();
  });
});
