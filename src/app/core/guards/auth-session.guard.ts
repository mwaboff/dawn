import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { safeReturnPath } from '../../shared/utils/return-path.utils';
import { AuthService } from '../services/auth.service';

export const authSessionGuard: CanActivateFn = (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.checkSession().pipe(
    map((user) => {
      if (user && !user.usernameChosen) {
        const path = route.routeConfig?.path;
        if (path !== 'choose-username' && path !== 'auth/callback') {
          return router.createUrlTree(['/choose-username'], { queryParams: { returnTo: safeReturnPath(state.url) } });
        }
      }
      return true;
    })
  );
};
