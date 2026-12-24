import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';

import { AdversaryCard } from './adversary-card';
import { AdversaryData } from './adversary-card.model';
import { RESTRICTED_CARD_TITLE, restrictedCardMessage } from '../daggerheart-card/daggerheart-card.model';

const MOCK_ADVERSARY: AdversaryData = {
  id: 1,
  name: 'Goblin Scout',
  tier: 1,
  adversaryType: 'MINION',
  difficulty: 10,
  hitPointMax: 3,
  stressMax: 2,
  evasion: 12,
  majorThreshold: 5,
  severeThreshold: 10,
  attackModifier: 3,
  weaponName: 'Short Bow',
  attackRange: 'VERY_CLOSE',
  // Real adversary `notation` is the backend's already-formatted printed line and already ends in
  // the abbreviated type (verified against the Core Rulebook's printed stat blocks) -- this mock
  // matches that shape so the damage-dedup fix is actually exercised, not just coincidentally passing.
  damage: { notation: '1d6+1 phy', damageType: 'PHYSICAL' },
  motivesAndTactics: 'Flee when outnumbered.',
  features: [
    { name: 'Sneak Attack', description: 'Deal extra damage from hiding.' },
  ],
  description: 'A quick and cowardly goblin.',
};

const MINIMAL_ADVERSARY: AdversaryData = {
  id: 2,
  name: 'Shadow',
  tier: 2,
  adversaryType: 'BRUISER',
};

// Shaped exactly like `mapAdversaryToAdversaryData`'s redacted-stub return (`adversary.mapper.ts`):
// `tier: 0`/`adversaryType: ''` placeholders that must never reach the page as fabricated fact.
const RESTRICTED_ADVERSARY: AdversaryData = {
  id: 99,
  name: RESTRICTED_CARD_TITLE,
  tier: 0,
  adversaryType: '',
  restricted: true,
  expansionName: 'Hope & Fear',
};

@Component({
  imports: [AdversaryCard],
  template: `
    <app-adversary-card
      [adversary]="adversary()"
      [layout]="layout()"
      [collapsibleFeatures]="collapsibleFeatures()"
      [detailsOnly]="detailsOnly()"
    />
  `,
})
class TestHost {
  adversary = signal<AdversaryData>(MOCK_ADVERSARY);
  layout = signal<'default' | 'wide'>('default');
  collapsibleFeatures = signal(false);
  detailsOnly = signal(false);
}

describe('AdversaryCard', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
    }).compileComponents();

    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the component', () => {
    const card = fixture.nativeElement.querySelector('.adversary-card');
    expect(card).toBeTruthy();
  });

  it('should render the adversary name', () => {
    const name = fixture.nativeElement.querySelector('.adversary-card__name');
    expect(name.textContent.trim()).toBe('Goblin Scout');
  });

  it('should render the adversary type as the primary subtitle, title-cased rather than the raw enum', () => {
    const subtitle = fixture.nativeElement.querySelector('.adversary-card__subtitle:not(.adversary-card__subtitle--secondary)');
    expect(subtitle.textContent.trim()).toBe('Minion');
  });

  it('should render the adversary type as a visible badge, title-cased rather than the raw enum', () => {
    const badge = fixture.nativeElement.querySelector('.adversary-card__type-badge');
    expect(badge.textContent.trim()).toBe('Minion');
  });

  it('should set a per-type glyph on the badge for CSS-generated content', () => {
    const badge = fixture.nativeElement.querySelector('.adversary-card__type-badge');
    expect(badge.getAttribute('data-glyph')).toBe('✱');
  });

  it('should not mark a non-elite type (MINION) with the elite badge modifier', () => {
    const badge = fixture.nativeElement.querySelector('.adversary-card__type-badge');
    expect(badge.classList.contains('adversary-card__type-badge--elite')).toBe(false);
  });

  it.each(['BRUISER', 'HORDE', 'LEADER', 'SOLO'])('should mark %s as an elite type', (adversaryType) => {
    host.adversary.set({ ...MOCK_ADVERSARY, adversaryType });
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('.adversary-card__type-badge');
    expect(badge.classList.contains('adversary-card__type-badge--elite')).toBe(true);
  });

  it.each(['MINION', 'SOCIAL', 'SUPPORT', 'RANGED', 'SKULK', 'STANDARD'])('should not mark %s as an elite type', (adversaryType) => {
    host.adversary.set({ ...MOCK_ADVERSARY, adversaryType });
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('.adversary-card__type-badge');
    expect(badge.classList.contains('adversary-card__type-badge--elite')).toBe(false);
  });

  it('should mark MINION with the minion badge modifier', () => {
    const badge = fixture.nativeElement.querySelector('.adversary-card__type-badge');
    expect(badge.classList.contains('adversary-card__type-badge--minion')).toBe(true);
  });

  it('should not mark a non-minion type (BRUISER) with the minion badge modifier', () => {
    host.adversary.set({ ...MOCK_ADVERSARY, adversaryType: 'BRUISER' });
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('.adversary-card__type-badge');
    expect(badge.classList.contains('adversary-card__type-badge--minion')).toBe(false);
  });

  it('should mark SOLO with both the elite and solo badge modifiers', () => {
    host.adversary.set({ ...MOCK_ADVERSARY, adversaryType: 'SOLO' });
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('.adversary-card__type-badge');
    expect(badge.classList.contains('adversary-card__type-badge--elite')).toBe(true);
    expect(badge.classList.contains('adversary-card__type-badge--solo')).toBe(true);
  });

  it('should not mark a non-solo elite type (BRUISER) with the solo badge modifier', () => {
    host.adversary.set({ ...MOCK_ADVERSARY, adversaryType: 'BRUISER' });
    fixture.detectChanges();

    const badge = fixture.nativeElement.querySelector('.adversary-card__type-badge');
    expect(badge.classList.contains('adversary-card__type-badge--solo')).toBe(false);
  });

  it('should render the tier as the secondary subtitle (Tier 1)', () => {
    const tier = fixture.nativeElement.querySelector('.adversary-card__subtitle--secondary');
    expect(tier.textContent.trim()).toBe('Tier 1');
  });

  it('should render tier as Tier 2 for tier 2', () => {
    host.adversary.set({ ...MOCK_ADVERSARY, tier: 2 });
    fixture.detectChanges();

    const tier = fixture.nativeElement.querySelector('.adversary-card__subtitle--secondary');
    expect(tier.textContent.trim()).toBe('Tier 2');
  });

  it('should have aria-label with name and title-cased type', () => {
    const card = fixture.nativeElement.querySelector('.adversary-card');
    expect(card.getAttribute('aria-label')).toBe('Goblin Scout, Minion adversary');
  });

  describe('Stat Blocks', () => {
    it('should render HP stat block when hitPointMax is provided', () => {
      const stats = Array.from<Element>(fixture.nativeElement.querySelectorAll('.adversary-card__stat'));
      const labels = stats.map(s =>
        (s as HTMLElement).querySelector('.adversary-card__stat-label')?.textContent?.trim()
      );
      expect(labels).toContain('HP');
    });

    it('should render Stress stat block when stressMax is provided', () => {
      const stats = Array.from<Element>(fixture.nativeElement.querySelectorAll('.adversary-card__stat'));
      const labels = stats.map(s =>
        (s as HTMLElement).querySelector('.adversary-card__stat-label')?.textContent?.trim()
      );
      expect(labels).toContain('Stress');
    });

    it('should render Evasion stat block when evasion is provided', () => {
      const stats = Array.from<Element>(fixture.nativeElement.querySelectorAll('.adversary-card__stat'));
      const labels = stats.map(s =>
        (s as HTMLElement).querySelector('.adversary-card__stat-label')?.textContent?.trim()
      );
      expect(labels).toContain('Evasion');
    });

    it('should render Difficulty stat block when difficulty is provided', () => {
      const stats = Array.from<Element>(fixture.nativeElement.querySelectorAll('.adversary-card__stat'));
      const labels = stats.map(s =>
        (s as HTMLElement).querySelector('.adversary-card__stat-label')?.textContent?.trim()
      );
      expect(labels).toContain('Difficulty');
    });

    it('should not render stats section when no stats are provided', () => {
      host.adversary.set(MINIMAL_ADVERSARY);
      fixture.detectChanges();

      const statsSection = fixture.nativeElement.querySelector('.adversary-card__stats');
      expect(statsSection).toBeFalsy();
    });

    it('should render correct HP value', () => {
      const stats = Array.from<Element>(fixture.nativeElement.querySelectorAll('.adversary-card__stat'));
      const hpStat = stats.find(s =>
        (s as HTMLElement).querySelector('.adversary-card__stat-label')?.textContent?.trim() === 'HP'
      ) as HTMLElement;
      const value = hpStat?.querySelector('.adversary-card__stat-value');
      expect(value?.textContent?.trim()).toBe('3');
    });
  });

  describe('Thresholds', () => {
    it('should render Major threshold when provided', () => {
      const thresholds = Array.from<Element>(fixture.nativeElement.querySelectorAll('.adversary-card__threshold'));
      const labels = thresholds.map(t =>
        (t as HTMLElement).querySelector('.adversary-card__threshold-label')?.textContent?.trim()
      );
      expect(labels).toContain('Major');
    });

    it('should render Severe threshold when provided', () => {
      const thresholds = Array.from<Element>(fixture.nativeElement.querySelectorAll('.adversary-card__threshold'));
      const labels = thresholds.map(t =>
        (t as HTMLElement).querySelector('.adversary-card__threshold-label')?.textContent?.trim()
      );
      expect(labels).toContain('Severe');
    });

    it('should not render thresholds section when no thresholds are provided', () => {
      host.adversary.set(MINIMAL_ADVERSARY);
      fixture.detectChanges();

      const thresholdsSection = fixture.nativeElement.querySelector('.adversary-card__thresholds');
      expect(thresholdsSection).toBeFalsy();
    });
  });

  describe('Attack Section', () => {
    it('should render attack section when weaponName is provided', () => {
      const attack = fixture.nativeElement.querySelector('.adversary-card__attack');
      expect(attack).toBeTruthy();
    });

    it('should render weapon name', () => {
      const weapon = fixture.nativeElement.querySelector('.adversary-card__weapon-name');
      expect(weapon.textContent.trim()).toBe('Short Bow');
    });

    it('should render the attack range as its printed title-cased term, not the raw enum', () => {
      const range = fixture.nativeElement.querySelector('.adversary-card__attack-range');
      expect(range.textContent.trim()).toBe('Very Close');
    });

    it('should render the damage notation once, not with the damage type appended a second time', () => {
      const damage = fixture.nativeElement.querySelector('.adversary-card__damage');
      expect(damage.textContent.trim()).toBe('1d6+1 phy');
    });

    it('should not render attack section when no weaponName', () => {
      host.adversary.set(MINIMAL_ADVERSARY);
      fixture.detectChanges();

      const attack = fixture.nativeElement.querySelector('.adversary-card__attack');
      expect(attack).toBeFalsy();
    });

    it('should not render attack range when not provided', () => {
      host.adversary.set({ ...MOCK_ADVERSARY, attackRange: undefined });
      fixture.detectChanges();

      const range = fixture.nativeElement.querySelector('.adversary-card__attack-range');
      expect(range).toBeFalsy();
    });

    it('should not render damage when not provided', () => {
      host.adversary.set({ ...MOCK_ADVERSARY, damage: undefined });
      fixture.detectChanges();

      const damage = fixture.nativeElement.querySelector('.adversary-card__damage');
      expect(damage).toBeFalsy();
    });
  });

  describe('Features', () => {
    it('should render features when provided', () => {
      const featuresSection = fixture.nativeElement.querySelector('.adversary-card__features');
      expect(featuresSection).toBeTruthy();
    });

    it('should not render features section when no features', () => {
      host.adversary.set(MINIMAL_ADVERSARY);
      fixture.detectChanges();

      const featuresSection = fixture.nativeElement.querySelector('.adversary-card__features');
      expect(featuresSection).toBeFalsy();
    });

    it('should not render features section when features is empty array', () => {
      host.adversary.set({ ...MOCK_ADVERSARY, features: [] });
      fixture.detectChanges();

      const featuresSection = fixture.nativeElement.querySelector('.adversary-card__features');
      expect(featuresSection).toBeFalsy();
    });

    it('should render features expanded by default when collapsibleFeatures is false', () => {
      const list = fixture.nativeElement.querySelector('.adversary-card__features-list');
      expect(list.classList.contains('adversary-card__features-list--expanded')).toBe(true);
    });

    it('should not render toggle button when collapsibleFeatures is false', () => {
      const toggle = fixture.nativeElement.querySelector('.adversary-card__features-toggle');
      expect(toggle).toBeFalsy();
    });
  });

  describe('Collapsible Features', () => {
    beforeEach(() => {
      host.collapsibleFeatures.set(true);
      fixture.detectChanges();
    });

    it('should render toggle button with correct count', () => {
      const toggle = fixture.nativeElement.querySelector('.adversary-card__features-toggle');
      expect(toggle).toBeTruthy();
      expect(toggle.textContent).toContain('1 Feature');
    });

    it('should start with features collapsed', () => {
      const list = fixture.nativeElement.querySelector('.adversary-card__features-list');
      expect(list.classList.contains('adversary-card__features-list--expanded')).toBe(false);
    });

    it('should expand features on toggle click', () => {
      const toggle = fixture.nativeElement.querySelector('.adversary-card__features-toggle');
      toggle.click();
      fixture.detectChanges();

      const list = fixture.nativeElement.querySelector('.adversary-card__features-list');
      expect(list.classList.contains('adversary-card__features-list--expanded')).toBe(true);
    });

    it('should collapse features on second toggle click', () => {
      const toggle = fixture.nativeElement.querySelector('.adversary-card__features-toggle');
      toggle.click();
      fixture.detectChanges();
      toggle.click();
      fixture.detectChanges();

      const list = fixture.nativeElement.querySelector('.adversary-card__features-list');
      expect(list.classList.contains('adversary-card__features-list--expanded')).toBe(false);
    });
  });

  describe('Experiences', () => {
    it('should render experiences in "description +modifier" format', () => {
      host.adversary.set({ ...MOCK_ADVERSARY, experiences: [{ description: 'Thief', modifier: 2 }] });
      fixture.detectChanges();

      const experience = fixture.nativeElement.querySelector('.adversary-card__experience');
      expect(experience.textContent.trim()).toBe('Thief +2');
    });

    it('should render a negative modifier without a doubled sign', () => {
      host.adversary.set({ ...MOCK_ADVERSARY, experiences: [{ description: 'Clumsy', modifier: -1 }] });
      fixture.detectChanges();

      const experience = fixture.nativeElement.querySelector('.adversary-card__experience');
      expect(experience.textContent.trim()).toBe('Clumsy −1');
    });

    it('should render multiple experiences', () => {
      host.adversary.set({
        ...MOCK_ADVERSARY,
        experiences: [{ description: 'Thief', modifier: 2 }, { description: 'Ambush', modifier: 1 }],
      });
      fixture.detectChanges();

      const experiences = fixture.nativeElement.querySelectorAll('.adversary-card__experience');
      expect(experiences.length).toBe(2);
    });

    it('should not render the experiences section when none are provided', () => {
      const section = fixture.nativeElement.querySelector('.adversary-card__experiences');
      expect(section).toBeFalsy();
    });
  });

  describe('Motives and Tactics', () => {
    it('should render motives and tactics when provided', () => {
      const tactics = fixture.nativeElement.querySelector('.adversary-card__tactics');
      expect(tactics).toBeTruthy();
    });

    it('should render tactics text content', () => {
      const tacticsText = fixture.nativeElement.querySelector('.adversary-card__tactics-text');
      expect(tacticsText.textContent.trim()).toBe('Flee when outnumbered.');
    });

    it('should not render tactics section when not provided', () => {
      host.adversary.set(MINIMAL_ADVERSARY);
      fixture.detectChanges();

      const tactics = fixture.nativeElement.querySelector('.adversary-card__tactics');
      expect(tactics).toBeFalsy();
    });
  });

  describe('Description', () => {
    it('should render description when provided', () => {
      const desc = fixture.nativeElement.querySelector('.adversary-card__description');
      expect(desc.textContent.trim()).toBe('A quick and cowardly goblin.');
    });

    it('should not render description when not provided', () => {
      host.adversary.set(MINIMAL_ADVERSARY);
      fixture.detectChanges();

      const desc = fixture.nativeElement.querySelector('.adversary-card__description');
      expect(desc).toBeFalsy();
    });
  });

  describe('Layout', () => {
    it('should not apply wide class by default', () => {
      const card = fixture.nativeElement.querySelector('.adversary-card');
      expect(card.classList.contains('adversary-card--wide')).toBe(false);
    });

    it('should apply wide class when layout is wide', () => {
      host.layout.set('wide');
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.adversary-card');
      expect(card.classList.contains('adversary-card--wide')).toBe(true);
    });

    it('should not apply wide class when layout is default', () => {
      host.layout.set('default');
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.adversary-card');
      expect(card.classList.contains('adversary-card--wide')).toBe(false);
    });
  });

  describe('Details only', () => {
    beforeEach(() => {
      host.detailsOnly.set(true);
      fixture.detectChanges();
    });

    it('leaves out the name, type, tier and numbers', () => {
      for (const part of ['header', 'stats', 'thresholds']) {
        expect(fixture.nativeElement.querySelector(`.adversary-card__${part}`)).toBeNull();
      }
    });

    it('keeps the attack, features, motives and description', () => {
      const text = fixture.nativeElement.textContent;
      for (const part of ['Short Bow', 'Sneak Attack', 'Flee when outnumbered.', 'A quick and cowardly goblin.']) {
        expect(text).toContain(part);
      }
    });
  });

  describe('Restricted adversary', () => {
    it('should render the classic face unchanged when restricted is absent', () => {
      const card = fixture.nativeElement.querySelector('.adversary-card');
      expect(card.classList.contains('adversary-card--restricted')).toBe(false);
      expect(fixture.nativeElement.querySelector('.adversary-card__restricted-message')).toBeFalsy();
    });

    it('should render the placeholder face and mark the card as restricted', () => {
      host.adversary.set(RESTRICTED_ADVERSARY);
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.adversary-card');
      expect(card.classList.contains('adversary-card--restricted')).toBe(true);

      expect(fixture.nativeElement.querySelector('.adversary-card__name').textContent.trim()).toBe(RESTRICTED_CARD_TITLE);

      const message = fixture.nativeElement.querySelector('.adversary-card__restricted-message');
      expect(message.textContent.trim()).toBe(restrictedCardMessage('Hope & Fear'));
    });

    it('should not render the type badge for a restricted adversary', () => {
      host.adversary.set(RESTRICTED_ADVERSARY);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.adversary-card__type-badge')).toBeFalsy();
    });

    it('should not render the fabricated tier subtitle for a restricted adversary', () => {
      host.adversary.set(RESTRICTED_ADVERSARY);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.adversary-card__subtitle--secondary')).toBeFalsy();
      expect(fixture.nativeElement.textContent).not.toContain('Tier 0');
    });

    it('should not render the stats/thresholds/attack/features body for a restricted adversary', () => {
      host.adversary.set(RESTRICTED_ADVERSARY);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.adversary-card__stats')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.adversary-card__thresholds')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.adversary-card__attack')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('.adversary-card__features')).toBeFalsy();
    });

    it('should degrade the message gracefully when expansionName is absent', () => {
      host.adversary.set({ ...RESTRICTED_ADVERSARY, expansionName: undefined });
      fixture.detectChanges();

      const message = fixture.nativeElement.querySelector('.adversary-card__restricted-message');
      expect(message.textContent).not.toContain('undefined');
    });

    it('should build the aria-label from the placeholder title, not the stub name field', () => {
      host.adversary.set(RESTRICTED_ADVERSARY);
      fixture.detectChanges();

      const card = fixture.nativeElement.querySelector('.adversary-card');
      expect(card.getAttribute('aria-label')).toBe(`${RESTRICTED_CARD_TITLE}, restricted adversary`);
    });
  });
});
