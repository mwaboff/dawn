import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';
import { CampaignResponse } from '../../shared/models/campaign-api.model';
import { CampaignService } from '../../shared/services/campaign.service';
import { isCampaignGameMaster } from '../../shared/utils/campaign-access.utils';

/** The most the server returns in one page. */
const MAX_CAMPAIGNS = 100;

/**
 * What "GM Screen" in the menu does for a signed-in user. The campaigns are asked for when it is
 * used, never on page load, so the navbar adds no request to a page view and never goes stale.
 */
@Injectable()
export class GmScreenMenu {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly campaignService = inject(CampaignService);
  private request?: Subscription;

  /** Filled only when there is more than one campaign to choose from. */
  readonly campaigns = signal<CampaignResponse[]>([]);
  readonly failed = signal(false);
  readonly loading = signal(false);
  readonly isOpen = computed(() => this.campaigns().length > 0 || this.failed());

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  toggle(): void {
    if (this.loading()) return;
    if (this.isOpen()) {
      this.close();
    } else {
      this.load();
    }
  }

  retry(): void {
    this.failed.set(false);
    this.load();
  }

  /** Also drops a request still on its way, so it cannot move the user later. */
  close(): void {
    this.request?.unsubscribe();
    this.loading.set(false);
    this.campaigns.set([]);
    this.failed.set(false);
  }

  private load(): void {
    this.loading.set(true);
    this.request = this.campaignService.getMyCampaigns(0, MAX_CAMPAIGNS).subscribe({
      next: page => this.openFor(page.content),
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  private openFor(campaigns: CampaignResponse[]): void {
    this.loading.set(false);
    const userId = this.authService.user()?.id;
    const run = campaigns.filter(c => !c.isEnded && isCampaignGameMaster(c, userId));
    if (run.length > 1) {
      this.campaigns.set(run);
    } else {
      this.router.navigate(run.length === 1 ? ['/campaign', run[0].id, 'gm-screen'] : ['/gm-screen']);
    }
  }
}
