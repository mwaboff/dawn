import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LANDING_CTA } from '../../landing.model';

@Component({
  selector: 'app-landing-cta',
  templateUrl: './landing-cta.html',
  styleUrl: './landing-cta.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
})
export class LandingCta {
  readonly cta = LANDING_CTA;
}
