import { Component, ChangeDetectionStrategy, inject, signal, OnInit } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { SignInReturn, isBackFromSignIn } from '../../core/services/sign-in-return.service';
import { CampaignService } from '../../shared/services/campaign.service';
import { JoinCampaignResponse } from '../../shared/models/campaign-api.model';

@Component({
  selector: 'app-campaign-join',
  templateUrl: './campaign-join.html',
  styleUrl: './campaign-join.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
})
export class CampaignJoin implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly campaignService = inject(CampaignService);
  private readonly signInReturn = inject(SignInReturn);

  /**
   * Opening the link is what accepts the invite. Coming back from the sign-in page is no such click, so
   * the page asks for one.
   */
  readonly asksFirst = signal(isBackFromSignIn(inject(Location).getState()));
  readonly joining = signal(false);
  readonly result = signal<JoinCampaignResponse | null>(null);
  readonly error = signal<'expired' | 'not-found' | 'unknown' | null>(null);

  ngOnInit(): void {
    if (!this.asksFirst()) this.join();
  }

  join(): void {
    this.asksFirst.set(false);
    this.joining.set(true);
    const token = this.route.snapshot.paramMap.get('token') ?? '';
    this.campaignService.joinCampaign(token).subscribe({
      next: (response) => {
        this.result.set(response);
        this.joining.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.joining.set(false);
        switch (err.status) {
          case 400:
            this.error.set('expired');
            break;
          case 401:
            this.signInReturn.onSessionEnded();
            break;
          case 404:
            this.error.set('not-found');
            break;
          default:
            this.error.set('unknown');
            break;
        }
      },
    });
  }
}
