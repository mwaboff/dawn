import { ChangeDetectionStrategy, Component, computed, inject, input, numberAttribute, OnInit } from '@angular/core';
import { Router } from '@angular/router';

import { HoldsChanges } from '../../../core/guards/unsaved-changes.guard';
import { JournalHistory } from '../../../shared/components/journal/journal-history';
import { JournalLive } from '../../../shared/components/journal/journal-live.service';
import { JournalSource } from '../../../shared/components/journal/journal-store.service';
import { GameTable } from '../../../shared/components/journal/table/game-table.service';
import { JournalView } from '../../../shared/components/journal/journal-view/journal-view';
import { SaveProblem } from '../../../shared/components/save-problem/save-problem';
import { EscapeStack } from '../../../shared/services/escape-stack.service';
import { ScreenLayout } from '../../../shared/services/screen-layout.service';
import { campaignPath } from '../../../shared/utils/campaign-routes.utils';
import { addressOfPlace } from './journal-address';

const SOURCES: Record<'GM' | 'PLAYER', JournalSource> = { GM: { role: 'gm' }, PLAYER: { role: 'player' } };

/** The Journal as a page of its own: for players, and for reading what a GM has once the campaign has ended. */
@Component({
  selector: 'app-journal-page',
  imports: [JournalView, SaveProblem],
  templateUrl: './journal-page.html',
  styleUrl: './journal-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [JournalLive, GameTable],
  host: { class: 'page-fill', '[class.page-bare]': 'isPhone()' },
})
export class JournalPage implements OnInit, HoldsChanges {
  private readonly escapeStack = inject(EscapeStack);
  protected readonly history = new JournalHistory({ address: addressOfPlace(), closeFront: () => this.escapeStack.closeWindow() });
  protected readonly live = inject(JournalLive);
  private readonly router = inject(Router);
  protected readonly isPhone = inject(ScreenLayout).isPhone;

  /** From the address. */
  readonly id = input.required({ transform: numberAttribute });

  protected readonly outside = this.history.origin ?? 'Campaign';
  /** Null until the server has said who this is. A stranger gets the same view, which says that nothing is here. */
  protected readonly source = computed<JournalSource | null>(() => {
    const role = this.live.status()?.role;
    if (role) return SOURCES[role];
    return this.live.connection() === 'gone' ? SOURCES.PLAYER : null;
  });

  ngOnInit(): void {
    this.live.start(this.id());
  }

  /** The browser's Back closes a window first, also at the first place. The router then goes forward again to this page. */
  canLeave(): boolean {
    return this.router.currentNavigation()?.trigger !== 'popstate' || !this.escapeStack.closeWindow();
  }

  protected leave(): void {
    if (this.history.origin) this.history.leave();
    else void this.router.navigateByUrl(campaignPath(this.id()));
  }
}
