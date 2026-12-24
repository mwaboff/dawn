import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withRouterConfig, RouteReuseStrategy, TitleStrategy } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { sameUserInterceptor } from './core/interceptors/same-user.interceptor';
import { PageReuseStrategy } from './core/services/page-reuse-strategy.service';
import { PageTitleStrategy } from './core/services/page-title-strategy.service';
import { watchChanges } from './shared/services/unsaved-changes.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // When a page refuses to be left, step the browser back to where it was. The default rewrites
      // the history entry instead, so Back would then go somewhere else.
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
    ),
    provideHttpClient(withFetch(), withInterceptors([watchChanges, sameUserInterceptor])),
    { provide: TitleStrategy, useClass: PageTitleStrategy },
    { provide: RouteReuseStrategy, useClass: PageReuseStrategy }
  ]
};
