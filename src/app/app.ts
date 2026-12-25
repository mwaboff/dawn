import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { SignOut } from './core/services/sign-out.service';
import { Navbar } from './layout/navbar/navbar';
import { Footer } from './layout/footer/footer';
import { PageOutlet } from './layout/page-outlet/page-outlet';
import { watchSignedInUser } from './shared/utils/signed-in-user.utils';

@Component({
  selector: 'app-root',
  imports: [PageOutlet, Navbar, Footer],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class App {
  protected readonly signOut = inject(SignOut);

  constructor() {
    watchSignedInUser();
  }
}
