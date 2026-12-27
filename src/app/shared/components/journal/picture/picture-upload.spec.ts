import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DRAWN, Drawing, drawn, stubDrawing } from '../../../testing/picture-drawing';
import { PictureUpload } from './picture-upload';

/** A JPEG as a phone writes it, with the place in its head. */
const PHOTO = new File(['\u00ff\u00d8 Exif GPSLatitude 52.31'], 'IMG at home.jpg', { type: 'image/jpeg' });
const PICTURE = { id: 'p4', title: '', width: 1200, height: 900 };

describe('PictureUpload', () => {
  let drawing: Drawing;
  let http: HttpTestingController;
  let component: EnvironmentInjector;
  let upload: PictureUpload;

  const request = (): TestRequest => http.expectOne(({ url }) => url.endsWith('/campaigns/7/journal/gm/pictures'));
  const lose = () => request().error(new ProgressEvent('error'));

  async function choose(file = PHOTO): Promise<void> {
    upload.choose(file);
    await drawn();
  }

  beforeEach(() => {
    drawing = stubDrawing();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    component = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    upload = runInInjectionContext(component, () => new PictureUpload(signal(7)));
  });

  afterEach(() => {
    http.verify();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([{ width: 300, height: 200 }, { width: 6000, height: 4500 }])('sends nothing of the file itself, with $width px', async image => {
    drawing.image = image;
    await choose();

    const sent = [...(request().request.body as FormData)];
    expect(sent.map(([name]) => name)).toEqual(['large', 'small', 'title']);
    for (const [name, value] of sent) {
      if (name === 'title') {
        expect(value).toBe('');
        continue;
      }
      const file = value as File;
      expect(file.name).not.toContain('home');
      expect(await file.text()).toContain(DRAWN);
      expect(await file.text()).not.toMatch(/Exif|GPS|52\.31/);
    }
  });

  it('shows the picture while it is on its way, and has it afterwards', async () => {
    await choose();
    expect(upload.preview()).toMatch(/^blob:/);
    expect(upload.isBusy()).toBe(true);

    request().flush(PICTURE);
    expect(upload.isBusy()).toBe(false);
    expect(upload.picture()).toEqual(PICTURE);
  });

  it.each([
    [413, 'Picture Too Large', 'This picture is too large.', 'another'],
    [415, 'Not A Picture', 'This file isn’t a picture.', 'another'],
    [507, 'Campaign Full', 'This campaign has no room for more pictures.', 'another'],
    [507, 'Server Full', 'The server has no room for more pictures right now.', 'again'],
    [400, 'Invalid Operation', 'This campaign has ended.', undefined],
    [401, 'Unauthorized', 'You are signed out.', 'again'],
    [404, 'Entity Not Found', 'This Journal isn’t open to you any more.', undefined],
    [500, 'Internal Server Error', 'Couldn’t upload this picture.', 'again'],
  ])('says why the server refused it: %i %s', async (status, error, message, remedy) => {
    await choose();
    request().flush({ status, error }, { status, statusText: error });

    expect(upload.problem()).toEqual({ message, ...(remedy && { remedy }) });
    expect(upload.isBusy()).toBe(false);
  });

  it('says that a file can\'t be opened, and sends nothing', async () => {
    drawing.image = null;
    await choose(new File(['text'], 'notes.txt', { type: 'text/plain' }));

    expect(upload.problem()).toEqual({ message: 'This file isn’t a picture.', remedy: 'another' });
  });

  it('sends the same picture once more without the file', async () => {
    await choose();
    lose();
    expect(upload.problem()?.message).toBe('Couldn’t upload this picture.');
    const drawnBefore = drawing.made.length;

    upload.send();
    expect(upload.problem()).toBeNull();
    request().flush(PICTURE);
    expect(upload.picture()).toEqual(PICTURE);
    expect(drawing.made).toHaveLength(drawnBefore);
  });

  it('gives up after a minute without an answer', async () => {
    await choose();
    request();
    vi.useFakeTimers();
    upload.send();
    const sent = request();
    vi.advanceTimersByTime(60_000);

    expect(sent.cancelled).toBe(true);
    expect(upload.problem()?.remedy).toBe('again');
  });

  it('sends it again by itself when a phone was locked and is back', async () => {
    await choose();
    window.dispatchEvent(new Event('blur'));
    lose();
    window.dispatchEvent(new Event('focus'));

    request().flush(PICTURE);
    expect(upload.picture()).toEqual(PICTURE);
  });

  it('sends it once more if the phone is back before the loss is noticed, and not for ever', async () => {
    await choose();
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    lose();
    lose();

    expect(upload.problem()?.remedy).toBe('again');
  });

  it('forgets the file before when another one is chosen', async () => {
    await choose();
    const first = request();
    await choose();

    expect(first.cancelled).toBe(true);
    request().flush(PICTURE);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(expect.stringMatching(/^blob:/));
  });

  it('stops with its component', async () => {
    await choose();
    const sent = request();
    const preview = upload.preview();
    component.destroy();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith(preview);
    expect(sent.cancelled).toBe(true);
    expect(upload.preview()).toBeNull();
  });
});
