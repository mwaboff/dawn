import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { CampaignResponse } from '../../../../../shared/models/campaign-api.model';
import { EncounterResponse } from '../../../../../shared/models/encounter-api.model';
import { EncounterCampaigns } from '../../encounter-campaigns.service';
import { EncounterDraft } from '../../encounter-draft';
import { partyOf } from '../../../../../shared/utils/party.utils';
import { CampaignLine } from './campaign-line';

const campaign = (id: number, levels: number[]) =>
  ({ id, name: `Campaign ${id}`, isEnded: false, playerCharacters: levels.map(level => ({ level })) }) as CampaignResponse;

describe('CampaignLine', () => {
  let fixture: ComponentFixture<CampaignLine>;
  let draft: EncounterDraft;
  const list = signal<readonly CampaignResponse[] | null>(null);
  const failed = signal(false);
  const page = (): HTMLElement => fixture.nativeElement;
  const text = () => page().textContent!.replace(/\s+/g, ' ').trim();
  const select = () => page().querySelector('select')!;
  const chosen = () => select().selectedOptions[0].textContent!.trim();

  function show(campaignId?: number) {
    const find = (id: number | undefined) => list()?.find(each => each.id === id);
    TestBed.configureTestingModule({
      imports: [CampaignLine],
      providers: [{
        provide: EncounterCampaigns,
        useValue: { list, failed, find, party: (id: number | undefined) => find(id) ? partyOf(find(id)!) : null },
      }],
    });
    draft = new EncounterDraft();
    draft.startIn(campaignId);
    fixture = TestBed.createComponent(CampaignLine);
    fixture.componentRef.setInput('draft', draft);
    fixture.detectChanges();
  }

  function choose(value: string) {
    select().value = value;
    select().dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    list.set([campaign(3, [5, 5, 6, 6, 7])]);
    failed.set(false);
  });

  it('puts the encounter in the campaign that is chosen, with its players and tier', () => {
    show();

    choose('3');

    expect([draft.campaignId(), draft.partySize(), draft.tier()]).toEqual([3, 5, 3]);
    choose('');
    expect(draft.campaignId()).toBeUndefined();
  });

  it("offers the campaign's numbers where they differ from the encounter's", () => {
    show();
    draft.load({ name: 'Ambush', partySize: 2, campaignId: 3, tier: 1, adversaries: [] } as unknown as EncounterResponse);
    fixture.detectChanges();

    page().querySelector<HTMLButtonElement>('.campaign__use')!.click();

    expect([draft.partySize(), draft.tier()]).toEqual([5, 3]);
  });

  it('says when the budget cannot count all the characters', () => {
    list.set([campaign(3, Array<number>(21).fill(2))]);

    show(3);

    expect(text()).toContain('This campaign has 21 characters. The budget counts 12 of them.');
  });

  it('names a campaign that the GM does not run any more', () => {
    show(9);

    expect(chosen()).toBe("A campaign you don't run any more");
  });

  it('does not say it is loading once loading has failed', () => {
    list.set(null);
    show(9);
    expect(chosen()).toBe('Loading…');

    failed.set(true);
    fixture.detectChanges();

    expect(chosen()).toBe('Its campaign');
  });
});
