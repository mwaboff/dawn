import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CardSurfaceDirective } from './card-surface.directive';
import { PreferencesService } from '../../core/services/preferences.service';

@Component({
  template: `<div class="surface" appCardSurface="dark-capable">content</div>`,
  imports: [CardSurfaceDirective],
})
class TestHost {}

describe('CardSurfaceDirective', () => {
  let fixture: ComponentFixture<TestHost>;
  let preferencesService: PreferencesService;

  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-card-theme');

    await TestBed.configureTestingModule({ imports: [TestHost] }).compileComponents();
    fixture = TestBed.createComponent(TestHost);
    preferencesService = TestBed.inject(PreferencesService);
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-card-theme');
  });

  function surfaceEl(): HTMLElement {
    return fixture.nativeElement.querySelector('.surface');
  }

  it.each([
    ['default', 'dark'],
    ['light', 'light'],
    ['dark', 'dark'],
  ] as const)(`resolves the '%s' preference to data-card-theme="%s"`, (preference, face) => {
    preferencesService.setCardTheme(preference);
    fixture.detectChanges();

    expect(surfaceEl().getAttribute('data-card-theme')).toBe(face);
  });

  it('updates the host attribute reactively when the preference changes', () => {
    preferencesService.setCardTheme('light');
    fixture.detectChanges();
    expect(surfaceEl().getAttribute('data-card-theme')).toBe('light');

    preferencesService.setCardTheme('dark');
    fixture.detectChanges();
    expect(surfaceEl().getAttribute('data-card-theme')).toBe('dark');
  });
});
