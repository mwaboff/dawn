import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { signIn } from '../../../core/models/sign-in-copy.model';
import { AuthService } from '../../../core/services/auth.service';
import { SignInReturn } from '../../../core/services/sign-in-return.service';
import { SignInPrompt } from './sign-in-prompt';

describe('SignInPrompt', () => {
  async function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter([{ path: '**', children: [], data: signIn('reference') }])] });
    await TestBed.inject(Router).navigateByUrl('/reference?q=axe');
    TestBed.inject(AuthService).clearUser();
    TestBed.inject(SignInReturn).askFor(TestBed.inject(Router).routerState.snapshot);
    const fixture = TestBed.createComponent(SignInPrompt);
    fixture.componentRef.setInput('heading', 'Sign in to open the page');
    fixture.componentRef.setInput('text', 'It is worth it.');
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('says what it is given', async () => {
    const { element } = await setup();
    expect(element.querySelector('h1')?.textContent).toBe('Sign in to open the page');
    expect(element.querySelector('p')?.textContent).toBe('It is worth it.');
  });

  it('links to the sign-in page with the way back', async () => {
    const { element } = await setup();
    const link = element.querySelector('a');
    expect(link?.textContent).toBe('Sign In');
    const url = new URL(link!.href);
    expect(url.pathname).toBe('/auth');
    expect(url.searchParams.get('returnTo')).toBe('/reference?q=axe');
  });

  it('gives way to the sign-in page in the history', async () => {
    const { element } = await setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    element.querySelector('a')!.click();
    expect(navigate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ replaceUrl: true }));
  });

  it('takes the focus only when it replaces a page in use', async () => {
    const { fixture, element } = await setup();
    document.body.append(element);
    await fixture.whenStable();
    expect(document.activeElement).not.toBe(element.querySelector('h1'));
    element.remove();

    const next = TestBed.createComponent(SignInPrompt);
    for (const [name, value] of Object.entries({ heading: 'Sign in', text: '', takesFocus: true })) next.componentRef.setInput(name, value);
    document.body.append(next.nativeElement);
    await next.whenStable();
    expect(document.activeElement).toBe((next.nativeElement as HTMLElement).querySelector('h1'));
    (next.nativeElement as HTMLElement).remove();
  });
});
