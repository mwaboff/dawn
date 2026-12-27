import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';

import { GmJournalIndex, GmJournalPage } from '../../../../models/journal-api.model';
import { ignoreHeldEnter, isSecondClick } from '../../../../utils/double-click.utils';
import { Popover } from '../../../popover/popover';
import { DeliberateTaps } from '../../audience/deliberate-taps';
import { nameOnPage } from '../../audience/describe-sharing';
import { JournalSharing } from '../../journal-sharing';
import { ShowWindow } from '../show-window/show-window';

/** Puts a page on the table, and takes it off again in the same place. Asks first if not everyone has the page. */
@Component({
  selector: 'app-journal-show-button',
  imports: [Popover, ShowWindow],
  template: `
    <button #opener type="button" class="btn btn--secondary" [attr.aria-label]="isShown() ? 'Stop showing ' + name() : 'Show ' + name() + ' on the table'"
      [attr.aria-disabled]="isWaiting() || null" (click)="press($event)" (keydown)="ignoreHeldEnter($event)">{{ isShown() ? 'Stop' : 'Show' }}</button>
    @if (isAsking()) {
      <app-popover [title]="'Show ' + name() + '?'" [origin]="opener" [startAtTitle]="true" (closed)="isAsking.set(false)">
        <app-journal-show-window [page]="page()" [index]="index()" [isWaiting]="isWaiting()" [hasChanged]="hasChanged()" (confirmed)="share($event)" />
      </app-popover>
    }
  `,
  styles: `
    :host { display: inline-flex; }
    .btn { width: 100%; min-width: 86px; min-height: 44px; padding-inline: 12px; font-size: .9375rem; }
    /* Most answers are here before anybody could see it. */
    .btn[aria-disabled] { opacity: .5; cursor: default; transition: opacity 0s .4s; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShowButton {
  private readonly taps = inject(DeliberateTaps);
  private readonly destroyRef = inject(DestroyRef);

  readonly sharing = input.required<JournalSharing>();
  readonly index = input.required<GmJournalIndex>();
  readonly page = input.required<GmJournalPage>();

  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  protected readonly name = computed(() => nameOnPage(this.page(), this.page().id));
  protected readonly isShown = computed(() => this.sharing().table.shown()?.pageId === this.page().id);
  /** What is on the table can always be stopped. */
  protected readonly isWaiting = computed(() => {
    const { table } = this.sharing();
    if (this.isShown()) return table.isStopping();
    return table.showing() === this.page().id || !this.sharing().isFree(this.page().id);
  });
  protected readonly isAsking = signal(false);
  protected readonly hasChanged = signal(false);
  /** "Stop" stands where "Show" was, for whoever taps again because the answer took a while. */
  private readonly hasJustChanged = this.taps.watch(() => this.isShown());

  protected press(event: MouseEvent): void {
    if (isSecondClick(event) || this.isWaiting() || this.taps.isHasty(event) || this.hasJustChanged(event)) return;
    if (this.isShown()) this.sharing().stop();
    else if (this.page().audience.kind === 'ALL') this.sharing().show(this.page(), false);
    else {
      this.hasChanged.set(false);
      this.isAsking.update(isAsking => !isAsking);
    }
  }

  protected share(page: GmJournalPage): void {
    this.isAsking.set(false);
    this.sharing().show(page, true, now => this.askAgain(now));
  }

  private askAgain({ id, audience }: GmJournalPage): boolean {
    // There is nothing to ask once everyone has it, and nobody to ask once the GM is elsewhere.
    if (audience.kind === 'ALL' || this.destroyRef.destroyed || this.page().id !== id) return false;
    this.hasChanged.set(true);
    this.isAsking.set(true);
    return true;
  }
}
