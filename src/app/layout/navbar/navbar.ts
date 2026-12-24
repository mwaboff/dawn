import { Component, ChangeDetectionStrategy, DestroyRef, ElementRef, signal, computed, effect, inject, viewChild, PLATFORM_ID } from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationSkipped, NavigationStart, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { ENCOUNTERS_LIST_PATH, ENCOUNTER_NEW_PATH } from '../../features/encounters/encounter-routes';
import { ITEMS_NEW_PATH } from '../../shared/utils/item-routes.utils';
import { EscapeStack } from '../../shared/services/escape-stack.service';
import { GmScreenMenu } from './gm-screen-menu.service';

/** How far the page scrolls before the bar goes from translucent to nearly solid. */
const SCROLLED_THRESHOLD_PX = 10;

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgTemplateOutlet],
  providers: [GmScreenMenu],
  host: {
    '(document:click)': 'onDocumentClick($event)'
  }
})
export class Navbar {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly isBrowser: boolean;
  readonly authService = inject(AuthService);
  readonly gmScreen = inject(GmScreenMenu);
  readonly encountersPath = ENCOUNTERS_LIST_PATH;

  /**
   * Whether the page has scrolled past the point where the bar goes opaque.
   *
   * A boolean rather than the raw `window.scrollY`: this app is zoneless, so every signal write
   * schedules a change-detection tick, and storing the pixel offset scheduled one per scroll frame
   * on every page to drive a flag that changes twice per scroll. Writing the comparison instead
   * means `set()` to the same value, which signals treat as a no-op.
   */
  readonly isScrolled = signal(false);
  readonly isDropdownOpen = signal(false);
  readonly isUserMenuOpen = signal(false);
  readonly isMobileMenuOpen = signal(false);
  readonly userInitial = computed(() => {
    const username = this.authService.user()?.username;
    return username ? username.charAt(0).toUpperCase() : '';
  });

  private readonly createBtnRef = viewChild<ElementRef<HTMLButtonElement>>('createBtn');
  private readonly userBtnRef = viewChild<ElementRef<HTMLButtonElement>>('userBtn');
  private readonly gmBtnRef = viewChild<ElementRef<HTMLButtonElement>>('gmBtn');
  private readonly burgerBtnRef = viewChild<ElementRef<HTMLButtonElement>>('burgerBtn');

  /**
   * Desktop and mobile each render the same three homogeneous "+ X" buttons in the same order --
   * unlike the rest of the nav (which mixes links, a conditional admin item, and dropdown
   * triggers between the two layouts), this sub-list has nothing layout-specific about it, so
   * it's data, not markup duplicated twice.
   */
  readonly createActions: { label: string; onSelect: () => void }[] = [
    { label: '+ Character', onSelect: () => this.onCreateCharacter() },
    { label: '+ Campaign', onSelect: () => this.onCreateCampaign() },
    { label: '+ Encounter', onSelect: () => this.onCreateEncounter() },
    { label: '+ Item', onSelect: () => this.onCreateItem() },
  ];

  private readonly isAnyMenuOpen = computed(() => this.isDropdownOpen() || this.isUserMenuOpen()
    || this.isMobileMenuOpen() || this.gmScreen.isOpen() || this.gmScreen.loading());

  constructor() {
    const escapeStack = inject(EscapeStack);
    effect(onCleanup => {
      if (this.isAnyMenuOpen()) onCleanup(escapeStack.add(event => this.onKeydown(event)));
    });

    // Skipped is a link to the page already shown, which must close the menus too.
    this.router.events.pipe(
      filter(event => event instanceof NavigationStart || event instanceof NavigationSkipped),
      takeUntilDestroyed(),
    ).subscribe(() => this.closeMobileMenu());

    this.isBrowser = isPlatformBrowser(this.platformId);
    if (this.isBrowser) {
      const handleScroll = () => {
        this.isScrolled.set(window.scrollY > SCROLLED_THRESHOLD_PX);
      };
      handleScroll();

      // Not a `host` binding like the other two listeners on this component, because `window`
      // is not reachable from one. Torn down explicitly so the closure stops pinning this
      // instance -- one navbar per document in production, but one per fixture in tests.
      window.addEventListener('scroll', handleScroll, { passive: true });
      this.destroyRef.onDestroy(() => window.removeEventListener('scroll', handleScroll));
    }
  }

  toggleDropdown(): void {
    this.isDropdownOpen.update(open => !open);
  }

  closeDropdown(): void {
    this.isDropdownOpen.set(false);
  }

  toggleUserMenu(): void {
    this.isUserMenuOpen.update(open => !open);
  }

  closeUserMenu(): void {
    this.isUserMenuOpen.set(false);
  }

  retryGmScreen(event: Event): void {
    // The button pressed is about to go, so focus moves to the one that opened the menu.
    (event.target as HTMLElement).closest('.nav-gm')?.querySelector('button')?.focus();
    this.gmScreen.retry();
  }

  toggleMobileMenu(): void {
    this.gmScreen.close();
    this.isMobileMenuOpen.update(open => !open);
  }

  closeMobileMenu(): void {
    this.gmScreen.close();
    this.isMobileMenuOpen.set(false);
  }

  onDocumentClick(event: Event): void {
    const target = event.target as HTMLElement;
    if (this.isDropdownOpen() && !target.closest('.nav-create-container')) {
      this.closeDropdown();
    }
    if (this.isUserMenuOpen() && !target.closest('.nav-user-container')) {
      this.closeUserMenu();
    }
    if (!target.closest('.nav-gm')) {
      this.gmScreen.close();
    }
    if (this.isMobileMenuOpen() && !target.closest('.nav-mobile-menu') && !target.closest('.nav-burger')) {
      this.closeMobileMenu();
    }
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // So that nothing behind the menu closes with it.
    if (this.isAnyMenuOpen()) event.preventDefault();
    if (this.isDropdownOpen()) {
      this.closeDropdown();
      this.createBtnRef()?.nativeElement.focus();
    }
    if (this.isUserMenuOpen()) {
      this.closeUserMenu();
      this.userBtnRef()?.nativeElement.focus();
    }
    if (this.gmScreen.isOpen() || this.gmScreen.loading()) {
      this.gmScreen.close();
      this.gmBtnRef()?.nativeElement.focus();
    }
    if (this.isMobileMenuOpen()) {
      this.closeMobileMenu();
      this.burgerBtnRef()?.nativeElement.focus();
    }
  }

  onCreateCharacter(): void {
    this.closeDropdown();
    this.closeMobileMenu();
    this.router.navigate(['/create-character']);
  }

  onCreateCampaign(): void {
    this.closeDropdown();
    this.closeMobileMenu();
    this.router.navigate(['/campaigns/create']);
  }

  onCreateEncounter(): void {
    this.closeDropdown();
    this.closeMobileMenu();
    this.router.navigate([ENCOUNTER_NEW_PATH]);
  }

  onCreateItem(): void {
    this.closeDropdown();
    this.closeMobileMenu();
    this.router.navigate([ITEMS_NEW_PATH]);
  }

  /** Leaves the page first: it may ask about unsaved changes, and "Stay" needs a session to save them with. */
  async onLogout(): Promise<void> {
    this.closeUserMenu();
    this.closeMobileMenu();
    if (!(await this.leavePage())) return;

    this.authService.logout().subscribe({
      next: () => this.router.navigate(['/']),
      error: (err) => { console.error('Logout failed:', err); this.router.navigate(['/']); }
    });
  }

  /** @returns false if the page is still there because the user chose to stay. */
  private leavePage(): Promise<boolean> {
    // Without a username every address leads to the page for choosing one, which has nothing to ask.
    if (this.authService.needsUsername()) return Promise.resolve(true);
    // 'reload' because the router also answers false when it is asked for the page already shown.
    return this.router.navigate(['/'], { onSameUrlNavigation: 'reload' })
      // A start page that can't be loaded is no reason to stay signed in.
      .catch(() => true);
  }

}
