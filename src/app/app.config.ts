import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withRouterConfig, RouteReuseStrategy, TitleStrategy } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { sameUserInterceptor } from './core/interceptors/same-user.interceptor';
import { noticeSessionEnd } from './core/interceptors/session-end.interceptor';
import { watchChanges } from './core/interceptors/unsaved-changes.interceptor';
import { PageReuseStrategy } from './core/services/page-reuse-strategy.service';
import { PageTitleStrategy } from './core/services/page-title-strategy.service';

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
    // watchChanges first: it also has to see a change that sameUserInterceptor holds back.
    // noticeSessionEnd last: it must only see what the server itself has refused.
    provideHttpClient(withFetch(), withInterceptors([watchChanges, sameUserInterceptor, noticeSessionEnd])),
    { provide: TitleStrategy, useClass: PageTitleStrategy },
    { provide: RouteReuseStrategy, useClass: PageReuseStrategy }
  ]
};
