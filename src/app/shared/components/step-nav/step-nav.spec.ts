import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, computed, signal } from '@angular/core';

import { StepNav } from './step-nav';
import { FlowTab } from '../../models/flow-step.model';
import { SheetLayout } from '../../models/preferences.model';
import { PreferencesService } from '../../../core/services/preferences.service';

// 'domain-trades' stands for an optional step: not finishing it keeps nothing closed.
const TABS: FlowTab[] = [
  { id: 'tier-achievements', label: 'Tier Achievements' },
  { id: 'advancements', label: 'Advancements' },
  { id: 'martial-stance', label: 'Martial Stance' },
  { id: 'domain-card', label: 'Domain Card' },
  { id: 'domain-trades', label: 'Card Trades' },
  { id: 'review', label: 'Review' },
];

@Component({
  template: `
    <app-step-nav
      ariaLabel="Level-up steps"
      idPrefix="lu-"
      [layout]="layout()"
      [tabs]="tabs()"
      [activeTab]="activeTab()"
      [completedSteps]="completedSteps()"
      [unfinishedSteps]="unfinishedSteps()"
      [blockedText]="blockedText()"
      [locked]="locked()"
      (tabSelected)="onTabSelected($event)"
    />
  `,
  imports: [StepNav],
})
class TestHost {
  layout = signal<SheetLayout>('classic');
  tabs = signal(TABS);
  activeTab = signal('tier-achievements');
  completedSteps = signal<Set<string>>(new Set());
  unfinishedSteps = computed(() =>
    new Set(this.tabs().map(t => t.id).filter(id => id !== 'domain-trades' && !this.completedSteps().has(id))));
  blockedText = signal<string | null | undefined>(undefined);
  locked = signal(false);
  selectedTab: string | null = null;

  onTabSelected(tabId: string): void {
    this.selectedTab = tabId;
    this.activeTab.set(tabId);
  }
}

describe('StepNav', () => {
  let hostFixture: ComponentFixture<TestHost>;
  let host: TestHost;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
    }).compileComponents();

    hostFixture = TestBed.createComponent(TestHost);
    host = hostFixture.componentInstance;
    hostFixture.detectChanges();
  });

  it('should create', () => {
    const tabNav = hostFixture.nativeElement.querySelector('app-step-nav');
    expect(tabNav).toBeTruthy();
  });

  describe('Initial State', () => {
    it('should render all 6 chapter markers', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = compiled.querySelectorAll('.chapter-marker');
      expect(markers.length).toBe(6);
    });

    it('should display step numbers in marker pips', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const pips = compiled.querySelectorAll('.marker-pip');
      expect(pips[0].textContent?.trim()).toBe('1');
      expect(pips[4].textContent?.trim()).toBe('5');
    });

    it('should display tab labels in marker labels', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const labels = compiled.querySelectorAll('.marker-label');
      expect(labels[0].textContent?.trim()).toBe('Tier Achievements');
      expect(labels[1].textContent?.trim()).toBe('Advancements');
    });

    it('should render the connecting trail line', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const trailLine = compiled.querySelector('.trail-line');
      expect(trailLine).toBeTruthy();
    });
  });

  describe('Tab Selection', () => {
    it('should emit tabSelected when a reachable marker is clicked', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const advancementsMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Advancements'
      ) as HTMLButtonElement;

      advancementsMarker.click();
      expect(host.selectedTab).toBe('advancements');
    });

    it('should apply active class to current marker', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      host.activeTab.set('advancements');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const activeMarkers = compiled.querySelectorAll('.chapter-marker.active');
      expect(activeMarkers.length).toBe(1);
      expect(activeMarkers[0].querySelector('.marker-label')?.textContent?.trim()).toBe('Advancements');
    });

    it('should remove active class from previously active marker', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      host.activeTab.set('advancements');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = compiled.querySelectorAll('.chapter-marker');
      const tierMarker = markers[0];
      expect(tierMarker.classList.contains('active')).toBe(false);
    });

    it('should not emit tabSelected when clicking a disabled tab', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const reviewMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Review'
      ) as HTMLButtonElement;

      host.selectedTab = null;
      reviewMarker.click();
      expect(host.selectedTab).toBeNull();
    });
  });

  describe('Disabled State', () => {
    it('should apply disabled class to unreachable future tabs', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const reviewMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Review'
      ) as HTMLElement;

      expect(reviewMarker.classList.contains('disabled')).toBe(true);
    });

    it('should not apply disabled class to current and previous tabs', () => {
      host.completedSteps.set(new Set(['tier-achievements', 'advancements']));
      host.activeTab.set('advancements');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const tierMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Tier Achievements'
      ) as HTMLElement;
      const advancementsMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Advancements'
      ) as HTMLElement;

      expect(tierMarker.classList.contains('disabled')).toBe(false);
      expect(advancementsMarker.classList.contains('disabled')).toBe(false);
    });

    it('should set aria-disabled attribute on disabled tabs', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const reviewMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Review'
      ) as HTMLElement;

      expect(reviewMarker.getAttribute('aria-disabled')).toBe('true');
    });

    it('should not set aria-disabled on reachable tabs', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const advancementsMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Advancements'
      ) as HTMLElement;

      expect(advancementsMarker.getAttribute('aria-disabled')).toBe('false');
    });
  });

  describe('Completed State', () => {
    it('should apply completed class to completed tabs', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      host.activeTab.set('advancements');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const tierMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Tier Achievements'
      ) as HTMLElement;

      expect(tierMarker.classList.contains('completed')).toBe(true);
    });

    it('should not apply completed class to incomplete tabs', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const advancementsMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Advancements'
      ) as HTMLElement;

      expect(advancementsMarker.classList.contains('completed')).toBe(false);
    });

    it('should display checkmark for completed tabs that are not active', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      host.activeTab.set('advancements');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const tierMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Tier Achievements'
      ) as HTMLElement;
      const pip = tierMarker.querySelector('.marker-pip');

      expect(pip?.textContent?.trim()).toBe('\u2713');
    });

    it('should display number for active tab even if completed', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const tierMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Tier Achievements'
      ) as HTMLElement;
      const pip = tierMarker.querySelector('.marker-pip');

      expect(pip?.textContent?.trim()).toBe('1');
    });
  });

  describe('Arrow Navigation', () => {
    it('should render previous and next arrow buttons', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.arrow-prev')).toBeTruthy();
      expect(compiled.querySelector('.arrow-next')).toBeTruthy();
    });

    it('should disable previous button on first step', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const prevBtn = compiled.querySelector('.arrow-prev') as HTMLButtonElement;
      expect(prevBtn.disabled).toBe(true);
    });

    it('should enable previous button when not on first step', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      host.activeTab.set('advancements');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const prevBtn = compiled.querySelector('.arrow-prev') as HTMLButtonElement;
      expect(prevBtn.disabled).toBe(false);
    });

    it('should disable next button when current step is not completed', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const nextBtn = compiled.querySelector('.arrow-next') as HTMLButtonElement;
      expect(nextBtn.disabled).toBe(true);
    });

    it('should enable next button when current step is completed', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const nextBtn = compiled.querySelector('.arrow-next') as HTMLButtonElement;
      expect(nextBtn.disabled).toBe(false);
    });

    it('should disable next button on last step', () => {
      const allCompleted = new Set<string>([
        'tier-achievements', 'advancements', 'martial-stance', 'domain-card', 'domain-trades', 'review',
      ]);
      host.completedSteps.set(allCompleted);
      host.activeTab.set('review');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const nextBtn = compiled.querySelector('.arrow-next') as HTMLButtonElement;
      expect(nextBtn.disabled).toBe(true);
    });

    it('should navigate to next step when next button is clicked', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const nextBtn = compiled.querySelector('.arrow-next') as HTMLButtonElement;

      nextBtn.click();
      expect(host.selectedTab).toBe('advancements');
    });

    it('should navigate to previous step when previous button is clicked', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      host.activeTab.set('advancements');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const prevBtn = compiled.querySelector('.arrow-prev') as HTMLButtonElement;

      prevBtn.click();
      expect(host.selectedTab).toBe('tier-achievements');
    });

    it('should display the current step label in the indicator', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const indicator = compiled.querySelector('.step-indicator');
      expect(indicator?.textContent?.trim()).toBe('Tier Achievements');
    });

    it('should update indicator label when step changes', () => {
      host.completedSteps.set(new Set(['tier-achievements', 'advancements']));
      host.activeTab.set('domain-card');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const indicator = compiled.querySelector('.step-indicator');
      expect(indicator?.textContent?.trim()).toBe('Domain Card');
    });

    it('should show next step label in next button', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const nextText = compiled.querySelector('.arrow-next .arrow-text');
      expect(nextText?.textContent?.trim()).toBe('Advancements');
    });

    it('should show previous step label in previous button', () => {
      host.completedSteps.set(new Set(['tier-achievements', 'advancements']));
      host.activeTab.set('domain-card');
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const prevText = compiled.querySelector('.arrow-prev .arrow-text');
      expect(prevText?.textContent?.trim()).toBe('Martial Stance');
    });

    it('should navigate sequentially through all steps when all are completed', () => {
      const allCompleted = new Set<string>([
        'tier-achievements', 'advancements', 'martial-stance', 'domain-card', 'domain-trades',
      ]);
      host.completedSteps.set(allCompleted);
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const nextBtn = compiled.querySelector('.arrow-next') as HTMLButtonElement;
      const expectedOrder: string[] = [
        'advancements', 'martial-stance', 'domain-card', 'domain-trades', 'review',
      ];

      expectedOrder.forEach((expectedTab) => {
        nextBtn.click();
        hostFixture.detectChanges();
        expect(host.activeTab()).toBe(expectedTab);
      });
    });
  });

  describe('Unfinished earlier steps', () => {
    it('should not offer Review from Card Trades while an earlier step is unfinished', () => {
      host.completedSteps.set(new Set(['tier-achievements', 'advancements', 'domain-card', 'domain-trades']));
      host.activeTab.set('domain-trades');
      hostFixture.detectChanges();

      const next = (hostFixture.nativeElement as HTMLElement).querySelector('.arrow-next') as HTMLButtonElement;
      expect(next.disabled).toBe(true);
    });

    it('should show the reason Next is closed when given one', () => {
      host.blockedText.set('Finish Martial Stance to continue.');
      hostFixture.detectChanges();

      const hint = (hostFixture.nativeElement as HTMLElement).querySelector('.blocking-step');
      expect(hint?.textContent).toBe('Finish Martial Stance to continue.');
    });

    it('should leave no space for a reason when none is offered', () => {
      expect((hostFixture.nativeElement as HTMLElement).querySelector('.blocking-step')).toBeNull();
    });

    it('should close every other step and both arrows while locked', () => {
      host.completedSteps.set(new Set(TABS.map(t => t.id)));
      host.activeTab.set('domain-card');
      host.locked.set(true);
      hostFixture.detectChanges();

      const el = hostFixture.nativeElement as HTMLElement;
      const others = Array.from(el.querySelectorAll('.chapter-marker:not(.active)'));
      expect(others.every(m => m.getAttribute('aria-disabled') === 'true')).toBe(true);
      expect(Array.from(el.querySelectorAll<HTMLButtonElement>('.arrow-button')).every(b => b.disabled)).toBe(true);
    });

    it('should keep Card Trades closed until the steps before it are finished', () => {
      const nav = hostFixture.debugElement.children[0].componentInstance as StepNav<string>;
      expect(nav.isTabDisabled('domain-trades')).toBe(true);
    });

    it('should open Review without visiting Card Trades, since trading is optional', () => {
      host.completedSteps.set(new Set(['tier-achievements', 'advancements', 'martial-stance', 'domain-card']));
      hostFixture.detectChanges();

      const nav = hostFixture.debugElement.children[0].componentInstance as StepNav<string>;
      expect(nav.isTabDisabled('review')).toBe(false);
    });
  });

  describe('Auto-scroll', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('calls scrollIntoView with behavior "smooth" when navigating via the next arrow', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      hostFixture.detectChanges();
      vi.advanceTimersByTime(0);

      const compiled = hostFixture.nativeElement as HTMLElement;
      const scrollIntoViewMock = vi.fn();
      const advancementsTab = compiled.querySelector('#lu-tab-advancements') as HTMLElement;
      advancementsTab.scrollIntoView = scrollIntoViewMock;

      const nextBtn = compiled.querySelector('.arrow-next') as HTMLButtonElement;
      nextBtn.click();
      hostFixture.detectChanges();
      vi.advanceTimersByTime(0);

      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    });

    it('passes behavior "auto" instead of "smooth" when the user prefers reduced motion', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [TestHost],
        providers: [
          { provide: PreferencesService, useValue: { effectiveMotion: () => 'reduced' } },
        ],
      });
      const reducedFixture = TestBed.createComponent(TestHost);
      const reducedHost = reducedFixture.componentInstance;
      reducedHost.completedSteps.set(new Set(['tier-achievements']));
      reducedFixture.detectChanges();
      vi.advanceTimersByTime(0);

      const compiled = reducedFixture.nativeElement as HTMLElement;
      const scrollIntoViewMock = vi.fn();
      const advancementsTab = compiled.querySelector('#lu-tab-advancements') as HTMLElement;
      advancementsTab.scrollIntoView = scrollIntoViewMock;

      reducedHost.activeTab.set('advancements');
      reducedFixture.detectChanges();
      vi.advanceTimersByTime(0);

      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        behavior: 'auto',
        inline: 'center',
        block: 'nearest',
      });
    });
  });

  describe('Keyboard navigation (roving tabindex)', () => {
    it('gives the active tab tabindex 0 and all others -1', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll<HTMLButtonElement>('.chapter-marker'));

      expect(markers[0].tabIndex).toBe(0);
      markers.slice(1).forEach(m => expect(m.tabIndex).toBe(-1));
    });

    it('moves focus to the next tab on ArrowRight without changing the active tab', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll<HTMLButtonElement>('.chapter-marker'));
      markers[0].focus();

      markers[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      hostFixture.detectChanges();

      expect(document.activeElement).toBe(markers[1]);
      expect(host.activeTab()).toBe('tier-achievements');
    });

    it('activates the focused tab on Enter', () => {
      host.completedSteps.set(new Set(['tier-achievements']));
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll<HTMLButtonElement>('.chapter-marker'));

      markers[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(host.selectedTab).toBe('advancements');
    });

    it('jumps to the last tab on End, skipping disabled tabs', () => {
      const allCompleted = new Set<string>([
        'tier-achievements', 'advancements', 'martial-stance', 'domain-card', 'domain-trades', 'review',
      ]);
      host.completedSteps.set(allCompleted);
      hostFixture.detectChanges();

      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll<HTMLButtonElement>('.chapter-marker'));
      markers[0].focus();

      markers[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      hostFixture.detectChanges();

      expect(document.activeElement).toBe(markers[markers.length - 1]);
    });
  });

  describe('Accessibility', () => {
    it('should have tablist role on nav container', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const nav = compiled.querySelector('[role="tablist"]');
      expect(nav).toBeTruthy();
    });

    it('should have tab role on each marker', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = compiled.querySelectorAll('[role="tab"]');
      expect(markers.length).toBe(6);
    });

    it('should have descriptive aria-labels with step numbers', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const firstMarker = compiled.querySelector('.chapter-marker');
      expect(firstMarker?.getAttribute('aria-label')).toBe('Step 1: Tier Achievements');
    });

    it('should announce a completed step in its aria-label', () => {
      host.completedSteps.set(new Set<string>(['tier-achievements']));
      hostFixture.detectChanges();

      const firstMarker = (hostFixture.nativeElement as HTMLElement).querySelector('.chapter-marker');
      expect(firstMarker?.getAttribute('aria-label')).toBe('Step 1: Tier Achievements, completed');
    });

    it('should set aria-selected on active marker', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const firstMarker = compiled.querySelector('.chapter-marker');
      expect(firstMarker?.getAttribute('aria-selected')).toBe('true');
    });

    it('should not set aria-selected on inactive markers', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const markers = Array.from(compiled.querySelectorAll('.chapter-marker'));
      const advancementsMarker = markers.find(
        (m) => m.querySelector('.marker-label')?.textContent?.trim() === 'Advancements'
      );
      expect(advancementsMarker?.getAttribute('aria-selected')).toBe('false');
    });

    it('should have aria-controls linking to tab panel', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const firstMarker = compiled.querySelector('.chapter-marker');
      expect(firstMarker?.getAttribute('aria-controls')).toBe('lu-panel-tier-achievements');
    });

    it('should have an accessible label on the nav element', () => {
      const compiled = hostFixture.nativeElement as HTMLElement;
      const nav = compiled.querySelector('.chapter-trail');
      expect(nav?.getAttribute('aria-label')).toBe('Level-up steps');
    });
  });

  describe('beta layout', () => {
    const el = () => hostFixture.nativeElement as HTMLElement;
    const heading = () => el().querySelector<HTMLElement>('.step-heading');
    const afterTimers = () => new Promise(resolve => setTimeout(resolve, 0));

    beforeEach(() => {
      host.layout.set('beta');
      host.completedSteps.set(new Set(['tier-achievements']));
      hostFixture.detectChanges();
    });

    it('names the current step and how many there are, without arrows', () => {
      expect(heading()?.textContent?.trim()).toBe('Tier Achievements, Step 1 of 6');
      expect(el().querySelector('.arrow-button')).toBeNull();
    });

    it('keeps every step and its number', () => {
      expect(Array.from(el().querySelectorAll('.marker-pip')).map(p => p.textContent?.trim())).toEqual(['1', '2', '3', '4', '5', '6']);
    });

    it('does not take focus when the page opens', async () => {
      await afterTimers();

      expect(document.activeElement).not.toBe(heading());
    });

    it('moves focus to the new step\'s heading when the step changes', async () => {
      host.activeTab.set('advancements');
      hostFixture.detectChanges();
      await afterTimers();

      expect(document.activeElement).toBe(heading());
      expect(heading()?.textContent).toContain('Advancements');
    });
  });

  it('leaves focus where it is in classic when the step changes', async () => {
    host.activeTab.set('advancements');
    hostFixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(hostFixture.nativeElement.contains(document.activeElement)).toBe(false);
    expect((hostFixture.nativeElement as HTMLElement).querySelector('.step-heading')).toBeNull();
  });
});
