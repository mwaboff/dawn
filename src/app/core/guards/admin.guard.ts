import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const adminGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.checkSession().pipe(
    map(() => {
      // A visitor is asked to sign in, in place of the page.
      if (authService.isAdmin() || authService.isSignedOut()) return true;
      router.navigate(['/403']);
      return false;
    })
  );
};
