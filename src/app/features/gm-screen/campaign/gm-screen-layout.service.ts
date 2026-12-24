import { BreakpointObserver } from '@angular/cdk/layout';
import { Injectable, Signal, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

/**
 * How the GM screen is laid out. `sideways` is a tablet on its side or a narrow window, with the party beside
 * the stage as on a desktop. `upright` has the party above the stage. A phone is one also when held sideways.
 */
export type GmLayout = 'desktop' | 'sideways' | 'upright' | 'phone';

const PHONE = '(max-width: 699px), (max-width: 1099px) and (max-height: 500px)';
const NARROWER_THAN_DESKTOP = '(max-width: 1099px)';
const PORTRAIT = '(orientation: portrait)';

/** The layout of the window as it is now. The style sheets follow it by class, so the widths are only here. */
@Injectable({ providedIn: 'root' })
export class GmScreenLayout {
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly isPhoneSize = this.matches(PHONE);
  private readonly isNarrow = this.matches(NARROWER_THAN_DESKTOP);
  private readonly isPortrait = this.matches(PORTRAIT);

  readonly layout = computed<GmLayout>(() => {
    if (this.isPhoneSize()) return 'phone';
    if (!this.isNarrow()) return 'desktop';
    return this.isPortrait() ? 'upright' : 'sideways';
  });
  readonly isPhone = computed(() => this.layout() === 'phone');

  private matches(query: string): Signal<boolean> {
    return toSignal(this.breakpoints.observe(query).pipe(map(state => state.matches)), { requireSync: true });
  }
}
