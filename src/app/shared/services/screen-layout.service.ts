import { BreakpointObserver } from '@angular/cdk/layout';
import { Injectable, Signal, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

/**
 * The kinds of window that a page lays itself out for. `sideways` is a tablet on its side or a narrow window,
 * which lays out much as a desktop does. A phone is one also when held sideways.
 */
export type ScreenKind = 'desktop' | 'sideways' | 'upright' | 'phone';

const PHONE = '(max-width: 699px), (max-width: 1099px) and (max-height: 500px)';
const NARROWER_THAN_DESKTOP = '(max-width: 1099px)';
const PORTRAIT = '(orientation: portrait)';

/**
 * The layout of the window as it is now. Style sheets follow it by class. Where only the room matters some
 * ask for a width themselves, so many repeat the 1099px below, or 1100px from the other side: search the
 * style sheets for both.
 */
@Injectable({ providedIn: 'root' })
export class ScreenLayout {
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly isPhoneSize = this.matches(PHONE);
  private readonly isNarrow = this.matches(NARROWER_THAN_DESKTOP);
  private readonly isPortrait = this.matches(PORTRAIT);

  readonly kind = computed<ScreenKind>(() => {
    if (this.isPhoneSize()) return 'phone';
    if (!this.isNarrow()) return 'desktop';
    return this.isPortrait() ? 'upright' : 'sideways';
  });
  readonly isPhone = computed(() => this.kind() === 'phone');

  private matches(query: string): Signal<boolean> {
    return toSignal(this.breakpoints.observe(query).pipe(map(state => state.matches)), { requireSync: true });
  }
}
