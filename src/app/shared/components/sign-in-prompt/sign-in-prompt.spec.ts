import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { SignInReturn } from '../../../core/services/sign-in-return.service';
import { SignInPrompt } from './sign-in-prompt';

describe('SignInPrompt', () => {
  async function setup() {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    await TestBed.inject(Router).navigateByUrl('/reference?q=axe');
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

  it('asks only while it is on screen', async () => {
    const { fixture } = await setup();
    const { isAsking } = TestBed.inject(SignInReturn);
    expect(isAsking()).toBe(true);
    fixture.destroy();
    expect(isAsking()).toBe(false);
  });
});
