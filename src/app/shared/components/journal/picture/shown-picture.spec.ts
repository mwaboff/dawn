import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalService } from '../../../services/journal.service';
import { ShownPicture } from './shown-picture';

describe('ShownPicture', () => {
  let fixture: ComponentFixture<ShownPicture>;
  let host: HTMLElement;
  const one = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector);
  const viewer = () => one('[role="dialog"]');

  async function press(selector: string): Promise<void> {
    one(selector)!.click();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [{ provide: JournalService, useValue: { pictureUrl: (_: number, id: string) => `/pictures/${id}` } }] });
    fixture = TestBed.createComponent(ShownPicture);
    fixture.componentRef.setInput('campaignId', 7);
    fixture.componentRef.setInput('picture', { id: 'p4' });
    fixture.componentRef.setInput('label', 'The harbor');
    host = fixture.nativeElement;
    document.body.append(host);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
  });

  it('opens on the whole screen, and the browser\'s Back closes it and gives the focus back', async () => {
    one('.open')!.focus();
    await press('.open');
    expect(viewer()!.getAttribute('aria-label')).toBe('The harbor');

    TestBed.inject(Location).back();
    await vi.waitFor(() => expect(viewer()).toBeNull());
    expect(document.activeElement).toBe(one('.open'));
  });

  it('says that a picture is missing, and tries again', async () => {
    one('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(host.textContent).toContain('This picture is missing.');
    expect(one('img')).toBeNull();

    await press('.again');
    expect(one<HTMLImageElement>('img')!.src).toContain('/pictures/p4');
  });

  it('gives another picture its own chance', async () => {
    one('img')!.dispatchEvent(new Event('error'));
    fixture.componentRef.setInput('picture', { id: 'p5' });
    await fixture.whenStable();

    expect(one<HTMLImageElement>('img')!.src).toContain('/pictures/p5');
  });

  it('says on the whole screen too that it is missing', async () => {
    await press('.open');
    viewer()!.querySelector('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();

    expect(viewer()!.textContent).toContain('This picture is missing.');
  });
});
