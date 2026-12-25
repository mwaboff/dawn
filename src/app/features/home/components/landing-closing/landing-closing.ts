import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LandingCta } from '../landing-cta/landing-cta';

@Component({
  selector: 'app-landing-closing',
  templateUrl: './landing-closing.html',
  styleUrls: ['../../landing-type.css', './landing-closing.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingCta],
})
export class LandingClosing {}
