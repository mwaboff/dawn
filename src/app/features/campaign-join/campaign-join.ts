import { Component, ChangeDetectionStrategy, inject, signal, OnInit } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../core/services/auth.service';
import { SignInReturn } from '../../core/services/sign-in-return.service';
import { CampaignService } from '../../shared/services/campaign.service';
import { JoinCampaignResponse } from '../../shared/models/campaign-api.model';

/** Kept in the history entry of the invite. An invite works once, so a reload or Back must not send it again. */
interface JoinedState {
  joined?: { userId: number | undefined; campaign: JoinCampaignResponse };
}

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
  private readonly authService = inject(AuthService);
  private readonly signInReturn = inject(SignInReturn);
  private readonly location = inject(Location);

  readonly joining = signal(true);
  readonly result = signal<JoinCampaignResponse | null>(null);
  readonly error = signal<'expired' | 'not-found' | 'unknown' | null>(null);

  ngOnInit(): void {
    const joined = this.joinedBefore();
    if (joined) {
      this.result.set(joined);
      this.joining.set(false);
      return;
    }

    const address = this.location.path();
    const token = this.route.snapshot.paramMap.get('token') ?? '';
    this.campaignService.joinCampaign(token).subscribe({
      next: (response) => {
        this.result.set(response);
        // Not in the history entry of another page, if the user has gone on meanwhile.
        if (this.location.path() === address) this.rememberJoined(response);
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

  private joinedBefore(): JoinCampaignResponse | null {
    const { joined } = (this.location.getState() ?? {}) as JoinedState;
    return joined && joined.userId === this.authService.user()?.id ? joined.campaign : null;
  }

  private rememberJoined(campaign: JoinCampaignResponse): void {
    const state: JoinedState = { joined: { userId: this.authService.user()?.id, campaign } };
    // The router keeps its own notes in there too.
    this.location.replaceState(this.location.path(), '', { ...(this.location.getState() as object | null), ...state });
  }
}
