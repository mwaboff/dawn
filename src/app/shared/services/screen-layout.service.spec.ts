import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, map } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { ScreenLayout } from './screen-layout.service';

describe('ScreenLayout', () => {
  it('tells a desktop, a tablet either way up and a phone apart, and follows the window', () => {
    const matching = new BehaviorSubject<readonly string[]>([]);
    const narrow = '(max-width: 1099px)';
    const portrait = '(orientation: portrait)';
    const phone = '(max-width: 699px), (max-width: 1099px) and (max-height: 500px)';
    TestBed.configureTestingModule({
      providers: [{
        provide: BreakpointObserver,
        useValue: { observe: (query: string) => matching.pipe(map(all => ({ matches: all.includes(query), breakpoints: {} }))) },
      }],
    });
    const screen = TestBed.inject(ScreenLayout);
    const at = (...queries: string[]) => {
      matching.next(queries);
      return screen.kind();
    };

    expect(at()).toBe('desktop');
    expect(at(portrait)).toBe('desktop');
    expect(at(narrow)).toBe('sideways');
    expect(at(narrow, portrait)).toBe('upright');
    expect(at(narrow, phone)).toBe('phone');
    expect(screen.isPhone()).toBe(true);
  });
});
