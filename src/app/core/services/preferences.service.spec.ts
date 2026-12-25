import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PreferencesService } from './preferences.service';
import { PREFERENCES_STORAGE_KEY } from '../../shared/models/preferences.model';

function clearDomAttrs(): void {
  document.documentElement.removeAttribute('data-density');
  document.documentElement.removeAttribute('data-motion');
  document.documentElement.removeAttribute('data-card-theme');
}

describe('PreferencesService', () => {
  let service: PreferencesService;

  beforeEach(() => {
    localStorage.clear();
    clearDomAttrs();
    TestBed.configureTestingModule({});
    service = TestBed.inject(PreferencesService);
  });

  afterEach(() => {
    localStorage.clear();
    clearDomAttrs();
  });

  describe('defaults', () => {
    it('defaults density to comfortable when nothing is stored or stamped', () => {
      expect(service.density()).toBe('comfortable');
    });

    it('defaults motion to system when nothing is stored or stamped', () => {
      expect(service.motion()).toBe('system');
    });

    it('defaults cardTheme to default when nothing is stored or stamped', () => {
      expect(service.cardTheme()).toBe('default');
    });

    it('defaults sheetLayout to beta when nothing is stored', () => {
      expect(service.sheetLayout()).toBe('beta');
    });
  });

  describe('setDensity / setMotion', () => {
    it('setDensity updates the density signal', () => {
      service.setDensity('condensed');

      expect(service.density()).toBe('condensed');
    });

    it('setMotion updates the motion signal', () => {
      service.setMotion('reduced');

      expect(service.motion()).toBe('reduced');
    });

    it('setDensity persists all preferences to localStorage', () => {
      service.setMotion('full');
      service.setDensity('condensed');

      const stored = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)!);
      expect(stored).toEqual({
        density: 'condensed',
        motion: 'full',
        sheetLayout: 'beta',
        sheetLayoutChosen: false,
        cardTheme: 'default',
        showCardActions: true,
      });
    });

    it('setMotion persists all preferences to localStorage', () => {
      service.setDensity('condensed');
      service.setMotion('reduced');

      const stored = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)!);
      expect(stored).toEqual({
        density: 'condensed',
        motion: 'reduced',
        sheetLayout: 'beta',
        sheetLayoutChosen: false,
        cardTheme: 'default',
        showCardActions: true,
      });
    });
  });

  describe('setSheetLayout', () => {
    it('updates the sheetLayout signal', () => {
      service.setSheetLayout('beta');

      expect(service.sheetLayout()).toBe('beta');
    });

    it('persists all preferences to localStorage', () => {
      service.setDensity('condensed');
      service.setMotion('reduced');
      service.setSheetLayout('beta');

      const stored = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)!);
      expect(stored).toEqual({
        density: 'condensed',
        motion: 'reduced',
        sheetLayout: 'beta',
        sheetLayoutChosen: true,
        cardTheme: 'default',
        showCardActions: true,
      });
    });

    it('writes the sheetLayoutChosen marker, even when choosing classic', () => {
      service.setSheetLayout('classic');

      const stored = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)!);
      expect(stored.sheetLayout).toBe('classic');
      expect(stored.sheetLayoutChosen).toBe(true);
    });
  });

  describe('setCardTheme', () => {
    it('updates the cardTheme signal', () => {
      service.setCardTheme('dark');

      expect(service.cardTheme()).toBe('dark');
    });

    it('persists all preferences to localStorage without clobbering the other three', () => {
      service.setDensity('condensed');
      service.setMotion('reduced');
      service.setSheetLayout('beta');
      service.setCardTheme('dark');

      const stored = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)!);
      expect(stored).toEqual({
        density: 'condensed',
        motion: 'reduced',
        sheetLayout: 'beta',
        sheetLayoutChosen: true,
        cardTheme: 'dark',
        showCardActions: true,
      });
    });
  });

  describe('showCardActions', () => {
    function serviceWith(stored: string): PreferencesService {
      localStorage.setItem(PREFERENCES_STORAGE_KEY, stored);
      TestBed.resetTestingModule();
      return TestBed.inject(PreferencesService);
    }

    it('is on when nothing is stored', () => {
      expect(service.showCardActions()).toBe(true);
    });

    it.each([
      ['a stored value from before this preference existed', '{"density":"condensed"}'],
      ['text', '{"showCardActions":"false"}'],
      ['null', '{"showCardActions":null}'],
      ['a number', '{"showCardActions":0}'],
      ['malformed JSON', 'not-json{{'],
    ])('is on for %s', (_name, stored) => {
      expect(serviceWith(stored).showCardActions()).toBe(true);
    });

    it('stays off after a reload and after changing every other preference', () => {
      service.setShowCardActions(false);
      service.setDensity('condensed');
      service.setMotion('reduced');
      service.setSheetLayout('beta');
      service.setCardTheme('dark');

      expect(serviceWith(localStorage.getItem(PREFERENCES_STORAGE_KEY)!).showCardActions()).toBe(false);
    });

    it('can be switched on again', () => {
      service.setShowCardActions(false);
      service.setShowCardActions(true);

      expect(serviceWith(localStorage.getItem(PREFERENCES_STORAGE_KEY)!).showCardActions()).toBe(true);
    });
  });

  describe('sheetLayoutChosen marker survives the other setters', () => {
    function freshService(): PreferencesService {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      return TestBed.inject(PreferencesService);
    }

    function storedBlob(): Record<string, unknown> {
      return JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)!);
    }

    const setters: [string, (s: PreferencesService) => void][] = [
      ['setDensity', (s) => s.setDensity('condensed')],
      ['setMotion', (s) => s.setMotion('reduced')],
      ['setCardTheme', (s) => s.setCardTheme('dark')],
      ['setShowCardActions', (s) => s.setShowCardActions(false)],
    ];

    for (const [name, apply] of setters) {
      it(`${name} moves a legacy unmarked classic user to beta and keeps the marker off`, () => {
        localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ sheetLayout: 'classic' }));
        const svc = freshService();
        expect(svc.sheetLayout()).toBe('beta');

        apply(svc);

        expect(storedBlob()['sheetLayoutChosen']).toBe(false);
        expect(freshService().sheetLayout()).toBe('beta');
      });

      it(`${name} keeps a user who explicitly chose classic on classic`, () => {
        localStorage.setItem(
          PREFERENCES_STORAGE_KEY,
          JSON.stringify({ sheetLayout: 'classic', sheetLayoutChosen: true }),
        );
        const svc = freshService();
        expect(svc.sheetLayout()).toBe('classic');

        apply(svc);

        expect(storedBlob()['sheetLayoutChosen']).toBe(true);
        expect(storedBlob()['sheetLayout']).toBe('classic');
        expect(freshService().sheetLayout()).toBe('classic');
      });

      it(`${name} never sets the marker for a user with nothing stored`, () => {
        apply(service);

        expect(storedBlob()['sheetLayoutChosen']).toBe(false);
      });
    }
  });

  describe('darkCapableCardFace', () => {
    it.each([
      ['default', 'dark'],
      ['light', 'light'],
      ['dark', 'dark'],
    ] as const)('resolves the %s preference to %s', (preference, face) => {
      service.setCardTheme(preference);

      expect(service.darkCapableCardFace()).toBe(face);
    });
  });

  describe('load on construction', () => {
    it('loads a previously stored density from localStorage', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ density: 'condensed', motion: 'full' }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.density()).toBe('condensed');
      expect(freshService.motion()).toBe('full');
    });
  });

  describe('invalid stored values fall back to defaults', () => {
    it('falls back to comfortable/system for a malformed JSON value', () => {
      localStorage.setItem(PREFERENCES_STORAGE_KEY, 'not-json{{');

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.density()).toBe('comfortable');
      expect(freshService.motion()).toBe('system');
    });

    it('falls back to comfortable for an unknown density value', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ density: 'spacious', motion: 'full' }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.density()).toBe('comfortable');
      expect(freshService.motion()).toBe('full');
    });

    it('falls back to system for an unknown motion value', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ density: 'condensed', motion: 'blazing' }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.density()).toBe('condensed');
      expect(freshService.motion()).toBe('system');
    });

    it('falls back to defaults when the stored value is not an object', () => {
      localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify('condensed'));

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.density()).toBe('comfortable');
      expect(freshService.motion()).toBe('system');
    });

    it('resolves a legacy unmarked classic sheetLayout to beta', () => {
      localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ sheetLayout: 'classic' }));

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.sheetLayout()).toBe('beta');
    });

    it('falls back to beta when the marker is present but the sheetLayout value is invalid', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ sheetLayout: 'psychedelic', sheetLayoutChosen: true }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.sheetLayout()).toBe('beta');
    });

    it('keeps an explicitly chosen classic sheetLayout (marker true)', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ sheetLayout: 'classic', sheetLayoutChosen: true }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.sheetLayout()).toBe('classic');
    });

    it('keeps an explicitly chosen beta sheetLayout (marker true)', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ sheetLayout: 'beta', sheetLayoutChosen: true }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.sheetLayout()).toBe('beta');
    });

    it('falls back to beta for a malformed JSON value', () => {
      localStorage.setItem(PREFERENCES_STORAGE_KEY, 'not-json{{');

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.sheetLayout()).toBe('beta');
    });

    it('falls back to beta when sheetLayout is missing from the stored value', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ density: 'condensed', motion: 'full' }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.sheetLayout()).toBe('beta');
    });

    it('falls back to beta for an unknown sheetLayout value', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ density: 'condensed', motion: 'full', sheetLayout: 'psychedelic' }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.sheetLayout()).toBe('beta');
    });

    /* Pins the upgrade path for a user whose stored blob predates the cardTheme feature entirely
       (no key at all, not just an unrecognized one) -- they get 'default' (which resolves to
       dark on the app root, same as before this preference existed), not a regression. Must not
       throw and must leave their other three preferences exactly as stored. */
    it('migrates a pre-cardTheme stored blob to default without disturbing the other three preferences', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ density: 'condensed', motion: 'reduced', sheetLayout: 'beta' }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      let freshService!: PreferencesService;
      expect(() => {
        freshService = TestBed.inject(PreferencesService);
      }).not.toThrow();

      expect(freshService.cardTheme()).toBe('default');
      expect(freshService.density()).toBe('condensed');
      expect(freshService.motion()).toBe('reduced');
      expect(freshService.sheetLayout()).toBe('beta');
    });

    it('falls back to default for an unknown cardTheme value', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ density: 'condensed', motion: 'full', cardTheme: 'psychedelic' }),
      );

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.cardTheme()).toBe('default');
    });

    it('keeps a stored explicit "light" or "dark" cardTheme value unchanged (pre-default-feature upgrade path)', () => {
      localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ cardTheme: 'light' }));

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.cardTheme()).toBe('light');
    });
  });

  describe('DOM attribute is the source of truth at startup', () => {
    it('initializes density from a pre-stamped DOM attribute over a different stored value', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ density: 'comfortable', motion: 'system' }),
      );
      document.documentElement.setAttribute('data-density', 'condensed');
      document.documentElement.setAttribute('data-motion', 'reduced');

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.density()).toBe('condensed');
      expect(freshService.motion()).toBe('reduced');
    });

    it('ignores an invalid DOM attribute and falls back to storage', () => {
      localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify({ density: 'condensed', motion: 'full' }),
      );
      document.documentElement.setAttribute('data-density', 'huge');

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.density()).toBe('condensed');
    });

    /* Unlike density/motion, data-card-theme on <html> holds the *resolved* dark-capable face
       ('light'/'dark'), not the raw preference -- 'default' never appears there. So cardTheme
       must always initialize from storage, even when a pre-stamped DOM attribute disagrees with
       what storage implies, or a 'default' preference could never survive a reload. */
    it('initializes cardTheme from storage even when a pre-stamped DOM attribute disagrees', () => {
      localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ cardTheme: 'light' }));
      document.documentElement.setAttribute('data-card-theme', 'dark');

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.cardTheme()).toBe('light');
    });

    it('initializes a "default" cardTheme from storage even though the DOM attribute is stamped "dark"', () => {
      localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ cardTheme: 'default' }));
      document.documentElement.setAttribute('data-card-theme', 'dark');

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      const freshService = TestBed.inject(PreferencesService);

      expect(freshService.cardTheme()).toBe('default');
    });
  });

  describe('DOM attribute stamping', () => {
    it('stamps data-density on <html> when density changes', () => {
      service.setDensity('condensed');
      TestBed.tick();

      expect(document.documentElement.getAttribute('data-density')).toBe('condensed');
    });

    it('stamps data-motion on <html> when motion changes', () => {
      service.setMotion('reduced');
      TestBed.tick();

      expect(document.documentElement.getAttribute('data-motion')).toBe('reduced');
    });

    it('stamps data-card-theme on <html> when cardTheme changes', () => {
      service.setCardTheme('dark');
      TestBed.tick();

      expect(document.documentElement.getAttribute('data-card-theme')).toBe('dark');
    });

    it('stamps all three attributes on construction to match the initial signals', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({});
      TestBed.inject(PreferencesService);
      TestBed.tick();

      expect(document.documentElement.getAttribute('data-density')).toBe('comfortable');
      expect(document.documentElement.getAttribute('data-motion')).toBe('system');
      expect(document.documentElement.getAttribute('data-card-theme')).toBe('dark');
    });
  });

  describe('effectiveMotion', () => {
    // jsdom does not implement matchMedia at all, so it must be stubbed directly rather than
    // spied on -- and removed afterward so the stub doesn't leak into other tests in this file.
    afterEach(() => {
      delete (window as { matchMedia?: unknown }).matchMedia;
    });

    it('resolves reduced/full motion directly without consulting matchMedia', () => {
      service.setMotion('reduced');
      expect(service.effectiveMotion()).toBe('reduced');

      service.setMotion('full');
      expect(service.effectiveMotion()).toBe('full');
    });

    it('resolves system via matchMedia to reduced when the OS prefers reduced motion', () => {
      window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;

      service.setMotion('system');

      expect(service.effectiveMotion()).toBe('reduced');
    });

    it('resolves system via matchMedia to full when the OS does not prefer reduced motion', () => {
      window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;

      service.setMotion('system');

      expect(service.effectiveMotion()).toBe('full');
    });
  });
});
