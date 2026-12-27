import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { JournalService } from '../../../../services/journal.service';
import { FakeJournalServer } from '../../../../testing/fake-journal-server';
import { drawn, stubDrawing } from '../../../../testing/picture-drawing';
import { PictureWindow } from './picture-window';

@Component({
  imports: [PictureWindow],
  template: `<button #opener>New</button>
    <app-journal-picture-window title="New picture" [campaignId]="7" [origin]="opener" [nameLabel]="nameLabel()" [needsName]="needsName()" [isAdding]="isAdding()" (chosen)="chosen($event)" (closed)="closed()" />`,
})
class Host {
  readonly nameLabel = signal<string | undefined>('Title');
  readonly needsName = signal(false);
  readonly isAdding = signal(false);
  readonly chosen = vi.fn();
  readonly closed = vi.fn();
}

describe('PictureWindow', () => {
  let server: FakeJournalServer;
  let fixture: ComponentFixture<Host>;
  const photo = new File(['a photo'], 'photo.jpg', { type: 'image/jpeg' });
  const window = () => document.querySelector<HTMLElement>('.popover')!;
  const button = (text: string) => Array.from(window().querySelectorAll('button')).find(element => element.textContent!.trim() === text);

  async function drop(file: File): Promise<Event> {
    const event = Object.assign(new Event('drop', { cancelable: true, bubbles: true }), { dataTransfer: { files: [file] } });
    document.body.dispatchEvent(event);
    await drawn();
    await fixture.whenStable();
    return event;
  }

  beforeEach(async () => {
    stubDrawing();
    server = new FakeJournalServer();
    TestBed.configureTestingModule({ providers: [{ provide: JournalService, useValue: server }] });
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('gives the picture with the name that was typed for it', async () => {
    await drop(photo);
    const field = window().querySelector<HTMLInputElement>('.form-input')!;
    field.value = ' The harbor ';
    field.dispatchEvent(new Event('input'));
    button('Add')!.click();

    expect(fixture.componentInstance.chosen).toHaveBeenCalledWith({ picture: server.pictures[0], name: 'The harbor' });
  });

  it('gives nothing before the server has the picture', async () => {
    server.next.push('silent');
    await drop(photo);
    button('Add')!.click();

    expect(window().textContent).toContain('Uploading');
    expect(fixture.componentInstance.chosen).not.toHaveBeenCalled();
  });

  it('gives it at once where no name is asked for', async () => {
    fixture.componentInstance.nameLabel.set(undefined);
    await drop(photo);

    expect(fixture.componentInstance.chosen).toHaveBeenCalledOnce();
  });

  it('takes a file that is dropped beside it, so that the app stays open', async () => {
    expect((await drop(photo)).defaultPrevented).toBe(true);
  });

  it('keeps the name when the picture has to be sent again', async () => {
    server.next.push(0);
    await drop(photo);
    expect(window().querySelector('[role="alert"]')!.textContent).toContain('Couldn’t upload this picture.');
    button('Try again')!.click();
    await fixture.whenStable();

    expect(button('Add')!.getAttribute('aria-disabled')).toBe('false');
  });

  it('asks for another file if this one can\'t be used', async () => {
    server.next.push(413);
    await drop(photo);
    button('Choose another')!.click();
    await fixture.whenStable();

    expect(button('Choose a picture')).toBeDefined();
  });

  it('closes with a click beside it, until it has something in it', async () => {
    const shade = document.querySelector<HTMLElement>('.popover__shade')!;
    expect(shade.classList).not.toContain('popover__shade--always');
    shade.click();
    expect(fixture.componentInstance.closed).toHaveBeenCalledOnce();

    server.next.push('silent');
    await drop(photo);
    shade.click();
    document.body.click();
    // The page behind can't be used either.
    expect(shade.classList).toContain('popover__shade--always');
    expect(fixture.componentInstance.closed).toHaveBeenCalledOnce();
  });

  it('covers the page as long as the picture waits for "Add"', async () => {
    await drop(photo);

    expect(document.querySelector('.popover__shade--always')).not.toBeNull();
  });

  it('asks for a name that is needed', async () => {
    fixture.componentInstance.needsName.set(true);
    await drop(photo);
    button('Add')!.click();
    await fixture.whenStable();

    const field = window().querySelector<HTMLInputElement>('.form-input')!;
    expect(window().querySelector('[role="alert"]')!.textContent).toBe('The page needs a title.');
    expect(document.activeElement).toBe(field);
    expect(fixture.componentInstance.chosen).not.toHaveBeenCalled();

    field.value = 'The harbor';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(window().querySelector('[role="alert"]')).toBeNull();
  });

  it('gives it once, and says that it is being added', async () => {
    await drop(photo);
    fixture.componentInstance.isAdding.set(true);
    await fixture.whenStable();
    button('Adding')!.click();

    expect(fixture.componentInstance.chosen).not.toHaveBeenCalled();
  });
});
