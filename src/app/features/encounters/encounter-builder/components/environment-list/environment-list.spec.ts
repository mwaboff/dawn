import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../../core/services/auth.service';
import { CardData } from '../../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { EnvironmentService } from '../../../../../shared/services/environment.service';
import { EnvironmentList } from './environment-list';

function environment(id: number, name: string, tier: number, description = ''): CardData {
  return {
    id, name, description, cardType: 'environment', subtitle: 'Traversal', metadata: { tier, difficulty: 10 + tier },
    features: [{ name: 'Rising Water', description: 'It rises.', subtitle: 'Reaction' }],
  };
}
const CARDS = [
  environment(1, 'Raging River', 1, 'A river to cross.'),
  environment(2, 'Collapsing Bridge', 2, 'Planks over a river.'),
  environment(3, 'Haunted City', 4),
  { id: 4, name: 'Content Not Available', restricted: true, description: '', cardType: 'environment' } as CardData,
];

describe('EnvironmentList', () => {
  let fixture: ComponentFixture<EnvironmentList>;
  let service: EnvironmentService;

  async function show(): Promise<void> {
    fixture = TestBed.createComponent(EnvironmentList);
    await fixture.whenStable();
  }
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: signal({ id: 1 }) } },
      ],
    });
    service = TestBed.inject(EnvironmentService);
    vi.spyOn(service, 'getAllEnvironments').mockReturnValue(of(CARDS));
  });

  const names = () => [...fixture.nativeElement.querySelectorAll('.row__name')].map(name => name.textContent.trim());
  const text = (selector: string) => fixture.nativeElement.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim();
  async function search(words: string): Promise<void> {
    const box: HTMLInputElement = fixture.nativeElement.querySelector('input');
    box.value = words;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }
  async function click(selector: string): Promise<void> {
    fixture.nativeElement.querySelector(selector).click();
    await fixture.whenStable();
  }

  it('lists all by name, without those the user may not see', async () => {
    await show();

    expect(names()).toEqual(['Collapsing Bridge', 'Haunted City', 'Raging River']);
    expect(text('.environments__summary')).toBe('3 environments');
  });

  it('finds words in names first, then in the texts', async () => {
    await show();

    await search('river');

    expect(names()).toEqual(['Raging River', 'Collapsing Bridge']);
  });

  it('filters by several tiers, and clears', async () => {
    await show();
    await click('[aria-label="Tier 2"]');
    await click('[aria-label="Tier 4"]');
    expect(names()).toEqual(['Collapsing Bridge', 'Haunted City']);
    expect(text('.environments__summary p')).toBe('2 of 3 environments');

    await click('.environments__clear');

    expect(names()).toHaveLength(3);
  });

  it('says when nothing matches', async () => {
    await show();

    await search('volcano');

    expect(text('.environments__empty')).toContain('No environment matches');
  });

  it('opens a stat block that says when each feature is used', async () => {
    await show();

    await click('.row__name');

    expect(text('app-run-environment-detail')).toContain('Rising WaterReaction');
  });

  it('hands over the whole card when one is chosen, and nothing when it is taken out', async () => {
    await show();
    const chosen: (CardData | undefined)[] = [];
    fixture.componentInstance.chosen.subscribe(card => chosen.push(card));

    await click('[aria-label="Use Collapsing Bridge"]');
    fixture.componentRef.setInput('chosenId', 2);
    await fixture.whenStable();
    await click('[aria-label="Remove Collapsing Bridge"]');

    expect(chosen).toEqual([CARDS[1], undefined]);
  });

  it('can load again after a failure', async () => {
    vi.spyOn(service, 'getAllEnvironments').mockReturnValueOnce(throwError(() => new Error('boom')));
    await show();
    document.body.append(fixture.nativeElement);
    expect(text('app-save-problem')).toContain("Couldn't load the environments.");

    await click('app-save-problem button');

    expect(names()).toHaveLength(3);
    expect(document.activeElement?.textContent).toBe('3 environments');
    fixture.nativeElement.remove();
  });
});
