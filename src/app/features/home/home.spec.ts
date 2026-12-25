import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { vi } from 'vitest';
import { of } from 'rxjs';
import { Home } from './home';
import { AuthService } from '../../core/services/auth.service';
import { UserService } from '../../shared/services/user.service';
import { CampaignService } from '../../shared/services/campaign.service';
import { LANDING_CHAPTERS } from './landing.model';

describe('Home', () => {
  let fixture: ComponentFixture<Home>;

  function setup(isLoggedIn = false): HTMLElement {
    const mockAuthService = {
      isLoggedIn: signal(isLoggedIn),
      user: signal(isLoggedIn ? { id: 1, username: 'Aragorn', usernameChosen: true, role: 'USER' } : null),
    };
    const emptyPage = { content: [], totalElements: 0, totalPages: 0, currentPage: 0, pageSize: 20 };
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: UserService, useValue: { getUserCharacterSheets: vi.fn().mockReturnValue(of(emptyPage)) } },
        { provide: CampaignService, useValue: { getMyCampaigns: vi.fn().mockReturnValue(of(emptyPage)) } },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  describe('when logged out', () => {
    it('renders the landing hero', () => {
      const el = setup();
      expect(el.querySelector('app-landing-hero')).toBeTruthy();
    });

    it('labels each chapter with its own heading', () => {
      const chapters = Array.from(setup().querySelectorAll('section.chapter'));
      const labels = chapters.map(c => c.querySelector(`#${c.getAttribute('aria-labelledby')}`)?.textContent);
      expect(labels).toEqual(LANDING_CHAPTERS.map(c => c.title));
    });

    it('renders one showcase row per step in each chapter', () => {
      const chapters = Array.from(setup().querySelectorAll('section.chapter'));
      const rows = chapters.map(c => c.querySelectorAll('app-landing-showcase').length);
      expect(rows).toEqual(LANDING_CHAPTERS.map(c => c.steps.length));
    });

    it('alternates the rows of a chapter so every second one is reversed', () => {
      const rows = Array.from(setup().querySelector('section.chapter')!.querySelectorAll('app-landing-showcase'));
      expect(rows.map(row => row.classList.contains('reversed'))).toEqual([false, true, false]);
    });

    it('marks only the Game Master chapter with the Fear die', () => {
      const chapters = Array.from(setup().querySelectorAll('section.chapter'));
      expect(chapters.map(c => c.classList.contains('chapter--fear'))).toEqual([false, true]);
    });

    it('renders the feature grid and closing call to action', () => {
      const el = setup();
      expect(el.querySelector('app-landing-features') && el.querySelector('app-landing-closing')).toBeTruthy();
    });

    it('does not render the dashboard', () => {
      const el = setup();
      expect(el.querySelector('app-dashboard')).toBeNull();
    });
  });

  describe('when logged in', () => {
    it('renders the dashboard', () => {
      const el = setup(true);
      expect(el.querySelector('app-dashboard')).toBeTruthy();
    });

    it('does not render the landing page', () => {
      const el = setup(true);
      expect(el.querySelector('app-landing-hero')).toBeNull();
    });
  });
});
