import { Directive, inject, input } from '@angular/core';
import { PreferencesService } from '../../core/services/preferences.service';

/**
 * The page behind the cards. Every page that shows the shared cards is dark, so the 'default'
 * cardTheme preference resolves to dark on all of them. An explicit 'light'/'dark' is absolute.
 */
export type CardSurfaceKind = 'dark-capable';

/**
 * Scopes the card-face design tokens (`--color-card-face`, `--color-card-ink`, etc. -- see
 * `styles.css`) to this element's subtree by stamping the resolved `data-card-theme` attribute
 * on the host, mirroring what the pre-paint script and `PreferencesService` already do for
 * `<html>`. Apply it to a wrapper element around any shared card so it renders correctly on a
 * surface other than the app root.
 *
 * @example
 * <div appCardSurface="dark-capable">
 *   <app-daggerheart-card ... />
 * </div>
 */
@Directive({
  selector: '[appCardSurface]',
  host: {
    '[attr.data-card-theme]': 'resolvedFace()',
  },
})
export class CardSurfaceDirective {
  private readonly preferencesService = inject(PreferencesService);

  readonly appCardSurface = input.required<CardSurfaceKind>();

  readonly resolvedFace = this.preferencesService.darkCapableCardFace;
}
