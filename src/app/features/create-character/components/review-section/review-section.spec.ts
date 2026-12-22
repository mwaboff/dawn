import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter } from '@angular/router';
import { describe, it, expect, beforeEach } from 'vitest';

import { ReviewSection } from './review-section';
import { CardData } from '../../../../shared/components/daggerheart-card/daggerheart-card.model';
import { TraitAssignments } from '../../models/trait.model';
import { Experience } from '../../../../shared/models/experience.model';
import { SubmitError } from '../../models/submit-error.model';
import { CompanionDraft } from '../../models/companion-draft.model';
import { CHARACTER_TABS } from '../../models/create-character.model';
import { MixedAncestrySelection } from '../ancestry-selector/ancestry-selector';

function makeCard(overrides: Partial<CardData> = {}): CardData {
  return {
    id: 1,
    name: 'Test Card',
    description: 'A test card',
    cardType: 'class',
    ...overrides,
  };
}

function makeClassCard(evasion = 8, hp = 6): CardData {
  return makeCard({
    cardType: 'class',
    name: 'Warrior',
    metadata: { startingEvasion: evasion, startingHitPoints: hp },
  });
}

function makeTraits(overrides: Partial<TraitAssignments> = {}): TraitAssignments {
  return {
    agility: 2,
    strength: 1,
    finesse: 1,
    instinct: 0,
    presence: 0,
    knowledge: -1,
    ...overrides,
  };
}

@Component({
  template: `
    <app-review-section
      [classCard]="classCard"
      [subclassCard]="subclassCard"
      [ancestryCard]="ancestryCard"
      [communityCard]="communityCard"
      [traits]="traits"
      [armor]="armor"
      [startingItems]="startingItems"
      [experiences]="experiences"
      [domainCards]="domainCards"
      [companionDraft]="companionDraft"
      [showCompanion]="showCompanion"
      [submitting]="submitting"
      [submitError]="submitError"
      (submitClicked)="onSubmitClicked()"
    />
  `,
  imports: [ReviewSection],
})
class TestHost {
  classCard = makeClassCard();
  subclassCard = makeCard({
    cardType: 'subclass',
    name: 'Shadow',
    subtitle: 'Ranger',
    subtitleSecondary: 'Midnight · Bone',
  });
  ancestryCard = makeCard({ cardType: 'ancestry', name: 'Elf' });
  communityCard = makeCard({ cardType: 'community', name: 'Nomadic' });
  traits = makeTraits();
  armor: CardData | null = null;
  startingItems = [{ name: 'Torch', isConsumable: false }];
  experiences: Experience[] = [{ name: 'Acrobatics', modifier: 2 }];
  domainCards: CardData[] = [
    makeCard({ id: 10, cardType: 'domain', name: 'Shadow Step', subtitle: 'Midnight' }),
    makeCard({ id: 11, cardType: 'domain', name: 'Bone Cage', subtitle: 'Bone' }),
  ];
  companionDraft: CompanionDraft | null = null;
  showCompanion = false;
  submitting = false;
  submitError: SubmitError | null = null;
  submitClickCount = 0;
  onSubmitClicked(): void { this.submitClickCount++; }
}

describe('ReviewSection', () => {
  let fixture: ComponentFixture<TestHost>;
  let host: TestHost;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
    }).compileComponents();
    fixture = TestBed.createComponent(TestHost);
    host = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-review-section')).toBeTruthy();
  });

  it('should display class name', () => {
    fixture.detectChanges();
    expect((fixture.nativeElement.textContent as string)).toContain('Warrior');
  });

  it('should display subclass name', () => {
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Shadow');
  });

  it('should display the subclass domains, not the associated class name', () => {
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Midnight · Bone');
  });

  it('should not display the associated class name in the domains row', () => {
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Ranger');
  });

  it('should display ancestry and community names', () => {
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Elf');
    expect(text).toContain('Nomadic');
  });

  it('should display base evasion from class metadata', () => {
    fixture.detectChanges();
    expect((fixture.nativeElement.textContent as string)).toContain('8');
  });

  it('should display hit points from class metadata', () => {
    fixture.detectChanges();
    expect((fixture.nativeElement.textContent as string)).toContain('6');
  });

  it('should display trait modifier with sign', () => {
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('+2');
    expect(text).toContain('-1');
  });

  it('should display completed experiences', () => {
    fixture.detectChanges();
    expect((fixture.nativeElement.textContent as string)).toContain('Acrobatics');
  });

  it('should not display incomplete experiences', () => {
    host.experiences = [{ name: '', modifier: null }];
    fixture.detectChanges();
    expect((fixture.nativeElement.textContent as string)).toContain('No experiences added');
  });

  it('should display domain card names', () => {
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Shadow Step');
    expect(text).toContain('Bone Cage');
  });

  function statValue(label: string): string {
    const rows = [...fixture.nativeElement.querySelectorAll('.review-row')] as HTMLElement[];
    const row = rows.find(r => r.querySelector('.review-label')?.textContent?.trim() === label);
    return row?.querySelector('.review-value')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  it('should show total evasion alongside its base when equipment changes it', () => {
    host.armor = makeCard({
      cardType: 'armor',
      name: 'Light Armor',
      metadata: {
        baseScore: 2,
        modifiers: [{ target: 'EVASION', operation: 'ADD', value: 1 }],
      },
    });
    fixture.detectChanges();
    expect(statValue('Evasion')).toBe('9 (base 8)');
  });

  it('should display default armor score 0 when no armor selected', () => {
    fixture.detectChanges();
    expect((fixture.nativeElement.textContent as string)).toContain('0');
  });

  it('should display the unarmored major threshold as the character level', () => {
    fixture.detectChanges();
    expect(statValue('Major Threshold')).toBe('1+');
  });

  it('should display the unarmored severe threshold as twice the character level', () => {
    fixture.detectChanges();
    expect(statValue('Severe Threshold')).toBe('2+');
  });

  it('should list the starting items and gold', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent as string).toContain('Torch');
    expect(statValue('Gold')).toBe('1 handful');
  });

  it('should add the character level to armor thresholds', () => {
    host.armor = makeCard({
      cardType: 'armor',
      metadata: { baseScore: 3, baseMajorThreshold: 6, baseSevereThreshold: 13 },
    });
    fixture.detectChanges();
    expect(statValue('Major Threshold')).toBe('7+');
    expect(statValue('Severe Threshold')).toBe('14+');
  });

  it('should include ancestry and subclass bonuses in the totals', () => {
    const granting = (target: string) => ({
      features: [{ name: 'Feature', description: '', modifiers: [{ target, operation: 'ADD', value: 1 }] }],
    });
    host.ancestryCard = makeCard({ cardType: 'ancestry', metadata: granting('STRESS_MAX') });
    host.subclassCard = makeCard({ cardType: 'subclass', metadata: granting('HIT_POINT_MAX') });
    fixture.detectChanges();
    expect(statValue('Stress')).toBe('0 / 7 (base 6)');
    expect(statValue('Hit Points')).toBe('7 (base 6)');
  });

  describe('Mixed Ancestry', () => {
    it('should display mixed badge when ancestry is mixed', () => {
      host.ancestryCard = makeCard({
        cardType: 'ancestry',
        name: 'Elf / Dwarf',
        metadata: { isMixed: true },
        features: [
          { name: 'Darkvision', description: 'See in darkness' },
          { name: 'Stonecunning', description: 'Know stone' },
        ],
      });
      fixture.detectChanges();
      const badge = fixture.nativeElement.querySelector('.review-badge');
      expect(badge).toBeTruthy();
      expect(badge.textContent.trim()).toBe('Mixed');
    });

    it('should not display mixed badge for single ancestry', () => {
      fixture.detectChanges();
      const badge = fixture.nativeElement.querySelector('.review-badge');
      expect(badge).toBeNull();
    });

    it('should display feature names when ancestry is mixed', () => {
      host.ancestryCard = makeCard({
        cardType: 'ancestry',
        name: 'Elf / Dwarf',
        metadata: { isMixed: true },
        features: [
          { name: 'Darkvision', description: 'See in darkness' },
          { name: 'Stonecunning', description: 'Know stone' },
        ],
      });
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Darkvision');
      expect(text).toContain('Stonecunning');
    });

    it('should indent mixed ancestry feature rows', () => {
      host.ancestryCard = makeCard({
        cardType: 'ancestry',
        name: 'Elf / Dwarf',
        metadata: { isMixed: true },
        features: [
          { name: 'Darkvision', description: 'See in darkness' },
        ],
      });
      fixture.detectChanges();
      const indentedRows = fixture.nativeElement.querySelectorAll('.review-row--indented');
      expect(indentedRows.length).toBe(1);
    });

    it('should not display feature rows for non-mixed ancestry', () => {
      fixture.detectChanges();
      const indentedRows = fixture.nativeElement.querySelectorAll('.review-row--indented');
      expect(indentedRows.length).toBe(0);
    });
  });

  describe('Submit Button', () => {
    it('should render the submit button', () => {
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('.btn--primary') as HTMLButtonElement;
      expect(button).toBeTruthy();
    });

    it('should show "Create Character" text when not submitting', () => {
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('.btn--primary') as HTMLButtonElement;
      expect(button.textContent?.trim()).toContain('Create Character');
    });

    it('should show "Creating Character..." text when submitting', () => {
      host.submitting = true;
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('.btn--primary') as HTMLButtonElement;
      expect(button.textContent?.trim()).toContain('Creating Character...');
    });

    it('should disable the button when submitting', () => {
      host.submitting = true;
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('.btn--primary') as HTMLButtonElement;
      expect(button.disabled).toBe(true);
    });

    it('should not disable the button when not submitting', () => {
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('.btn--primary') as HTMLButtonElement;
      expect(button.disabled).toBe(false);
    });

    it('should emit submitClicked when button is clicked', () => {
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('.btn--primary') as HTMLButtonElement;
      button.click();
      expect(host.submitClickCount).toBe(1);
    });

    it('should display generic error message when provided', () => {
      host.submitError = { message: 'Failed to create character. Please try again.' };
      fixture.detectChanges();
      const banner = fixture.nativeElement.querySelector('.submit-error-banner') as HTMLElement;
      const title = fixture.nativeElement.querySelector('.submit-error-title') as HTMLElement;
      expect(banner).toBeTruthy();
      expect(title?.textContent?.trim()).toContain('Failed to create character');
    });

    it('should display field errors when provided', () => {
      host.submitError = {
        message: 'Validation Failed',
        fieldErrors: { name: 'Character name is required' },
      };
      fixture.detectChanges();
      const title = fixture.nativeElement.querySelector('.submit-error-title') as HTMLElement;
      const items = fixture.nativeElement.querySelectorAll('.submit-error-item');
      expect(title?.textContent?.trim()).toContain('Validation Failed');
      expect(items.length).toBe(1);
      expect(items[0].textContent).toContain('Character name is required');
    });

    it('should not display error banner when submitError is null', () => {
      fixture.detectChanges();
      const banner = fixture.nativeElement.querySelector('.submit-error-banner');
      expect(banner).toBeNull();
    });
  });

  describe('Companion', () => {
    function buildDraft(overrides: Partial<CompanionDraft['payload']> = {}): CompanionDraft {
      return {
        payload: {
          name: 'Rufus',
          description: undefined,
          evasion: 10,
          attackName: 'Bite',
          attackRange: 'MELEE',
          damageDice: 'D6',
          damageType: 'MAGIC',
          stressMax: 3,
          ...overrides,
        },
        experiences: [{ name: 'Tracker', modifier: 2 }, { name: 'Loyal Guardian', modifier: 2 }],
      };
    }

    it('shows "no companion" when nothing was drafted', () => {
      host.showCompanion = true;
      fixture.detectChanges();
      expect((fixture.nativeElement.textContent as string)).toContain('No companion');
    });

    it('shows the drafted companion once it has its required fields', () => {
      host.showCompanion = true;
      host.companionDraft = buildDraft();
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Rufus');
      expect(text).toContain('Bite');
      expect(text).toContain('d6');
      expect(text).toContain('Melee');
      expect(statValue('Attack')).toBe('Bite (d6 Magic, Melee)');
      expect(text).toContain('10');
    });

    it('shows both starting companion experiences, each at +2', () => {
      host.showCompanion = true;
      host.companionDraft = buildDraft();
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Tracker');
      expect(text).toContain('Loyal Guardian');
    });

    it('treats an incomplete draft (missing attack name) as no companion', () => {
      host.showCompanion = true;
      host.companionDraft = buildDraft({ attackName: '' });
      fixture.detectChanges();
      expect((fixture.nativeElement.textContent as string)).toContain('No companion');
    });

    it('treats a draft with only one named starting experience as no companion', () => {
      host.showCompanion = true;
      host.companionDraft = {
        payload: {
          name: 'Rufus',
          description: undefined,
          evasion: 10,
          attackName: 'Bite',
          attackRange: 'MELEE',
          damageDice: 'D6',
          stressMax: 3,
        },
        experiences: [{ name: 'Tracker', modifier: 2 }, { name: '', modifier: 2 }],
      };
      fixture.detectChanges();
      expect((fixture.nativeElement.textContent as string)).toContain('No companion');
    });

    it('omits the Companion section entirely for a class that cannot have one', () => {
      host.showCompanion = false;
      host.companionDraft = null;
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent as string).not.toContain('Companion');
    });

  });
});

describe('ReviewSection in beta', () => {
  let fixture: ComponentFixture<ReviewSection>;
  let el: HTMLElement;

  const STANCE = makeCard({ id: 30, name: 'Favored' });
  const DRAFT: CompanionDraft = {
    payload: { name: 'Rufus', evasion: 10, attackName: 'Bite', attackRange: 'MELEE', damageDice: 'D6', damageType: 'PHYSICAL', stressMax: 3 },
    experiences: [{ name: 'Tracker', modifier: 2 }, { name: 'Loyal', modifier: 2 }],
  };

  function render(inputs: Record<string, unknown> = {}): void {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(ReviewSection);
    const all = {
      cardFormat: 'beta',
      showSubmit: false,
      classCard: makeClassCard(),
      subclassCard: makeCard({ name: 'Shadow', subtitleSecondary: 'Midnight · Bone' }),
      ancestryCard: makeCard({ name: 'Elf' }),
      communityCard: makeCard({ name: 'Nomadic' }),
      traits: makeTraits(),
      experiences: [{ name: 'Acrobatics', modifier: 2 }],
      domainCards: [makeCard({ id: 10, name: 'Shadow Step', subtitle: 'Midnight' })],
      startingItems: [{ name: 'Torch', isConsumable: false }, { name: 'Minor Health Potion', isConsumable: true }],
      ...inputs,
    };
    Object.entries(all).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  /** The text a reader sees, with a space between neighbouring elements. */
  function clean(node: Element): string {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    while (walker.nextNode()) parts.push(walker.currentNode.textContent!.replace(/\s+/g, ' ').trim());
    return parts.filter(Boolean).join(' ');
  }
  const panel = (title: string) => [...el.querySelectorAll('app-review-panel')].find(p => clean(p.querySelector('h3')!) === title)!;
  const rows = (title: string) => [...panel(title).querySelectorAll('.recap-row, .recap-item, .recap-note')].map(clean);

  it('opens the step behind every section, and offers no link for the calculated stats', () => {
    render({ editable: true, showCompanion: true, companionDraft: DRAFT, martialStances: [STANCE] });
    const opened: string[] = [];
    fixture.componentInstance.edit.subscribe(step => opened.push(step));

    el.querySelectorAll<HTMLButtonElement>('.recap-edit').forEach(link => link.click());

    // Bonuses belong to Experiences, whose total Review shows.
    const steps = CHARACTER_TABS.map(tab => tab.id).filter(id => id !== 'review' && id !== 'bonuses');
    expect([...opened].sort()).toEqual([...steps].sort());
    expect(panel('Starting stats').querySelector('button')).toBeNull();
  });

  it('has no Edit links while the steps are locked', () => {
    render({ editable: false, showCompanion: true });
    expect(el.querySelector('.recap-edit')).toBeNull();
  });

  it('lists each feature of a mixed ancestry with where it came from', () => {
    const feature = (name: string) => ({ name, description: '' });
    render({
      ancestryCard: makeCard({ name: 'Elf / Dwarf' }),
      ancestryMix: {
        ancestry1: makeCard({ name: 'Elf' }), ancestry2: makeCard({ id: 2, name: 'Dwarf' }),
        feature1: feature('Darkvision'), feature2: feature('Tough'), expansionId: 1,
      } satisfies MixedAncestrySelection,
    });

    expect(rows('Class and heritage')).toContain('Ancestry Elf / Dwarf Darkvision, from Elf Tough, from Dwarf');
  });

  it('shows each trait as the sheet will, with the assigned value where gear changes it', () => {
    const modifier = (target: string) => ({ target, operation: 'ADD', value: -1 });
    render({
      armor: makeCard({ id: 5, name: 'Full Plate', metadata: { baseScore: 4, modifiers: [modifier('AGILITY')] } }),
      primaryWeapon: makeCard({ id: 6, name: 'Longbow', metadata: { modifiers: [modifier('FINESSE')] } }),
    });

    expect(rows('Traits')).toEqual([
      'Agility +1 (base +2)', 'Strength +1', 'Finesse +0 (base +1)', 'Instinct +0', 'Presence +0', 'Knowledge -1',
    ]);
  });

  it('marks the items the player chose, and puts gold last', () => {
    render();
    const items = rows('Items & Armor');

    expect(items[1]).toContain('Minor Health Potion (your choice)');
    expect(items[1]).not.toContain('Torch (your choice)');
    expect(items.at(-1)).toBe('Gold 1 handful');
  });

  it('shows stances and the companion that will be created', () => {
    render({ martialStances: [STANCE], showCompanion: true, companionDraft: DRAFT });

    expect(rows('Martial Stances')).toEqual(['Favored']);
    expect(rows('Companion')).toEqual(['Name Rufus', 'Evasion 10', 'Attack Bite d6 Physical, Melee', 'Stress 0 / 3', 'Tracker +2', 'Loyal +2']);
  });

  it('includes a companion description when there is one', () => {
    render({ showCompanion: true, companionDraft: { ...DRAFT, payload: { ...DRAFT.payload, description: 'A grey wolf' } } });

    expect(rows('Companion')).toContain('Description A grey wolf');
  });

  it('keeps the unsaved details and the way out after a partial save', () => {
    render({
      createdSheetId: 12,
      submitError: { message: 'Your character was created, but these details were not saved.', unsaved: ['Experience: Acrobatics'] },
    });
    const error = el.querySelector('[role="alert"]')!;

    expect(clean(error)).toContain('Experience: Acrobatics');
    expect(el.querySelector('a.btn')?.getAttribute('href')).toBe('/character/12');
  });
});
