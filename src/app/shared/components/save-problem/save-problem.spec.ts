import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { SaveProblem } from './save-problem';

@Component({
  imports: [SaveProblem],
  template: `
    <app-save-problem [message]="message()" [retryLabel]="retryLabel()" (retry)="retries = retries + 1">
      <button>Drop it</button>
    </app-save-problem>
  `,
})
class Host {
  readonly message = signal('Not saved: Stress');
  readonly retryLabel = signal<string | undefined>('Try again to save Stress');
  retries = 0;
}

describe('SaveProblem', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let element: HTMLElement;

  const buttonTexts = () => Array.from(element.querySelectorAll('button'), button => button.textContent?.trim());

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    host = fixture.componentInstance;
    element = fixture.nativeElement;
  });

  it('announces the message', () => {
    expect(element.querySelector('[role="alert"]')?.textContent).toBe('Not saved: Stress');
  });

  it('follows a message that changes', () => {
    host.message.set('Not saved: Stress, Note');
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent).toBe('Not saved: Stress, Note');
  });

  it('tells a screen reader what is tried again', () => {
    expect(element.querySelector('button')?.getAttribute('aria-label')).toBe('Try again to save Stress');
  });

  it('emits when the user tries again', () => {
    element.querySelector('button')?.click();

    expect(host.retries).toBe(1);
  });

  it('shows other ways out after the first button', () => {
    expect(buttonTexts()).toEqual(['Try again', 'Drop it']);
  });

  it('has no button to try again without a label for it', () => {
    host.retryLabel.set(undefined);
    fixture.detectChanges();

    expect(buttonTexts()).toEqual(['Drop it']);
  });
});
