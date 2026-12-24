import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AdversaryData } from '../../../../../shared/components/adversary-card/adversary-card.model';
import { EncounterResponse } from '../../../../../shared/models/encounter-api.model';
import { EncounterDraft } from '../../encounter-draft';
import { FightRow } from './fight-row';

const guard: AdversaryData = { id: 2, name: 'Bladed Guard', tier: 1, adversaryType: 'STANDARD' };
const hidden: AdversaryData = { id: 9, name: 'Content Not Available', restricted: true, expansionName: 'Another Book' };

@Component({
  imports: [FightRow],
  template: `@for (row of draft().rows(); track row.adversary.id) {
    <app-fight-row
      [row]="row"
      [partySize]="4"
      (stepped)="draft().step(row.adversary.id, $event)"
      (copyRemoved)="draft().removeOne($event)"
      (removalsUndone)="draft().undoRemovals(row.adversary.id)"
      (named)="draft().nameCopy($event.localId, $event.label)"
      (tierChanged)="draft().changeTier($event.localId, $event.tier)"
    />
  }`,
})
class Host {
  readonly draft = signal(new EncounterDraft());
}

describe('FightRow', () => {
  let fixture: ComponentFixture<Host>;
  let draft: EncounterDraft;

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    draft = fixture.componentInstance.draft();
  });
  afterEach(() => fixture.nativeElement.remove());

  async function show(adversary: AdversaryData, count: number): Promise<void> {
    draft.add(adversary, count);
    await fixture.whenStable();
  }
  const find = <T extends HTMLElement>(selector: string) => fixture.nativeElement.querySelector(selector) as T;
  const all = <T extends HTMLElement>(selector: string) => [...fixture.nativeElement.querySelectorAll(selector)] as T[];
  const text = (selector: string) => find(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  async function press(label: string): Promise<void> {
    const button = all('button').find(candidate => (candidate.getAttribute('aria-label') ?? candidate.textContent!.trim()) === label);
    button!.focus();
    button!.click();
    await fixture.whenStable();
  }
  async function change(field: HTMLInputElement | HTMLSelectElement, value: string, event: string): Promise<void> {
    field.value = value;
    field.dispatchEvent(new Event(event));
    await fixture.whenStable();
  }

  it('counts up and down', async () => {
    await show(guard, 2);

    await press('Add 1 Bladed Guard');
    await press('Add 1 Bladed Guard');
    await press('Remove 1 Bladed Guard');

    expect(text('.stepper__value')).toBe('3');
  });

  describe('when the last one is taken out', () => {
    beforeEach(async () => {
      await show(guard, 1);
      draft.nameCopy(draft.rows()[0].copies[0].localId, 'Grim');
      await press('Remove 1 Bladed Guard');
    });

    it('stays, says what is gone, and moves focus to Undo', () => {
      expect(text('.row__removal')).toBe('Removed: “Grim”');
      expect(find('app-quantity-stepper')).toBeNull();
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Undo removing Bladed Guard');
    });

    it('brings it back with its name on Undo', async () => {
      await press('Undo removing Bladed Guard');

      expect(text('.stepper__value')).toBe('1');
      expect(text('.row__facts')).toBe('Standard, tier 1, “Grim”');
      expect(document.activeElement?.classList).toContain('row__name');
    });
  });

  it('offers Undo in a row that is still there only when a name or tier went with it', async () => {
    await show(guard, 3);
    await press('Remove 1 Bladed Guard');
    expect(find('.row__removal')).toBeNull();

    for (const copy of draft.rows()[0].copies) draft.nameCopy(copy.localId, 'Grim');
    await press('Remove 1 Bladed Guard');
    expect(text('.row__removal')).toBe('Removed: “Grim”Undo');

    await press('Undo');
    expect(text('.stepper__value')).toBe('2');
  });

  describe('its copies', () => {
    beforeEach(async () => {
      await show(guard, 2);
      find('.row__name').click();
      await fixture.whenStable();
    });

    it('each take a name, and the row says so when it is closed', async () => {
      const [first, second] = all<HTMLInputElement>('.copies__name');
      await change(first, 'Grim', 'input');
      expect(text('.row__facts')).toBe('Standard, tier 1, “Grim”');

      await change(second, 'Bold', 'input');
      find('.row__name').click();
      await fixture.whenStable();

      expect(find('.copies')).toBeNull();
      expect(text('.row__facts')).toBe('Standard, tier 1, 2 named');
    });

    it('each take a tier, and back', async () => {
      const [first, second] = all<HTMLSelectElement>('.copies__tier');

      await change(first, '3', 'change');
      expect(text('.row__facts')).toBe('Standard, mixed tiers');

      await change(second, '3', 'change');
      expect(text('.row__facts')).toBe('Standard, tier 3, was 1');

      await change(first, '', 'change');
      await change(second, '', 'change');
      expect(draft.rows()[0].copies.map(copy => copy.tierOverride)).toEqual([undefined, undefined]);
    });

    it('can be taken out one by one', async () => {
      await change(all<HTMLInputElement>('.copies__name')[1], 'Bold', 'input');

      await press('Remove Bladed Guard 1');

      expect(draft.rows()[0].copies.map(copy => copy.label)).toEqual(['Bold']);
    });
  });

  it('shows a tier that was changed earlier as chosen', async () => {
    await show(guard, 1);
    draft.changeTier(draft.rows()[0].copies[0].localId, 4);
    await fixture.whenStable();
    find('.row__name').click();
    await fixture.whenStable();

    expect(find<HTMLSelectElement>('.copies__tier').value).toBe('4');
  });

  it('only lets an adversary the user may not see be taken out, and put back', async () => {
    await show(hidden, 2);
    draft.markSaved(draft.toSend(), { name: 'Ambush', partySize: 4, adversaries: [] } as unknown as EncounterResponse);
    expect(text('.row__facts')).toBe('From Another Book');
    expect(find('.row__name--button')).toBeNull();

    await press('Add 1 Content Not Available');
    expect(text('.stepper__value')).toBe('2');

    await press('Remove 1 Content Not Available');
    expect(text('.stepper__value')).toBe('1');
    await press('Add 1 Content Not Available');
    expect(text('.stepper__value')).toBe('2');
  });
});
