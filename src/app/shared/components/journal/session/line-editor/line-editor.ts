import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';

import { DeliberateTaps } from '../../../../services/deliberate-taps.service';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { EVERYONE, GM_ONLY } from '../../audience/audience-changes';
import { AudienceLabel } from '../../audience/audience-label/audience-label';
import { AudienceMark } from '../../audience/audience-mark';
import { PartSign } from '../../audience/part-readers';
import { readFirst } from '../../audience/read-first';
import { LineBox } from '../line-box/line-box';
import { isPerhapsShared } from '../line-drafts.service';
import { GmLine, SessionWriting } from '../session-writing';

/** One line of a session while the GM changes it. A new one that couldn't be saved can still get other readers. */
@Component({
  selector: 'app-journal-line-editor',
  imports: [AudienceLabel, AudienceMark, LineBox],
  template: `
    <app-journal-line-box label="Change this line" [value]="writing().edited()?.text ?? ''" (typed)="writing().typeEdited($event)" (keydown)="onKey($event)" />
    @if (line().waiting?.problem; as problem) {
      <p class="problem">Not saved: {{ problem }}.</p>
    } @else if (isPerhapsShared()) {
      <p class="note">Everyone may have this line already.</p>
    }
    @if (isAsking()) {
      <div class="buttons" role="group" aria-label="Delete this line?">
        <button type="button" class="journal-link" (click)="isAsking.set(false)">Keep it</button>
        <p class="question">Delete this line?</p>
        <button type="button" class="btn btn--danger" (keydown)="ignoreHeldEnter($event)" (click)="remove($event)">Delete</button>
      </div>
    } @else {
      <div class="buttons">
        <button type="button" class="journal-link delete" (click)="isAsking.set(true)">Delete</button>
        @if (sign(); as sign) {
          <app-journal-audience-label [sign]="sign" />
        }
        <button type="button" class="journal-link cancel" (click)="writing().stopEditing()">Cancel</button>
        @if (sign()) {
          <button type="button" class="btn btn--primary" [disabled]="isBlank()" (keydown)="ignoreHeldEnter($event)" (click)="save($event)">Save</button>
        } @else {
          <span class="who">
            <button type="button" class="btn btn--secondary" [disabled]="isBlank()" (keydown)="ignoreHeldEnter($event)" (click)="save($event, 'GM')">
              <app-journal-audience-mark aria-hidden="true" [audience]="gmOnly" />GM only
            </button>
            <button type="button" class="btn btn--secondary" [disabled]="isBlank()" (keydown)="ignoreHeldEnter($event)" (click)="share($event)">
              <app-journal-audience-mark aria-hidden="true" [audience]="everyone" />Everyone
            </button>
          </span>
        }
      </div>
    }
  `,
  styles: `
    :host { --control-min-h: 44px; display: block; min-width: 0; }
    .buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 8px; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: .9375rem; }
    .btn:disabled { opacity: .5; cursor: default; }
    .delete { color: var(--color-error-text-on-dark); }
    .cancel { margin-left: auto; justify-content: center; }
    .who { display: flex; flex: 1 0 100%; gap: 10px; }
    .who .btn { flex: 1; }
    .question { flex: 1; text-align: right; }
    .problem, .note { margin-top: 8px; }
    .problem { color: var(--color-error-text-on-dark); }
  `,
  styleUrl: '../../journal-shared.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineEditor {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly taps = inject(DeliberateTaps);

  readonly writing = input.required<SessionWriting>();
  readonly line = input.required<GmLine>();
  /** Who sees it. Null for a line that the server never had. */
  readonly sign = input.required<PartSign | null>();
  readonly isWide = input.required<boolean>();

  protected readonly ignoreHeldEnter = ignoreHeldEnter;
  private readonly box = viewChild.required(LineBox);
  protected readonly isAsking = signal(false);
  protected readonly isBlank = computed(() => !this.writing().edited()?.text.trim());
  /** Whoever wants to take it back has to know. */
  protected readonly isPerhapsShared = computed(() => {
    const { waiting } = this.line();
    return waiting !== null && isPerhapsShared(waiting);
  });
  protected readonly everyone = EVERYONE;
  protected readonly gmOnly = GM_ONLY;

  private readonly hasToRead = readFirst(() => this.line().waiting?.problem);

  constructor() {
    afterNextRender(() => {
      this.box().focus();
      this.bringIntoSight();
    });
  }

  bringIntoSight(): void {
    this.host.scrollIntoView?.({ block: 'nearest' });
  }

  protected remove(event: MouseEvent): void {
    if (this.taps.isMeant(event)) this.writing().deleteEdited(this.line());
  }

  protected share(event: MouseEvent): void {
    if (this.taps.isMeant(event)) this.save(event, 'ALL');
  }

  protected save(event: Event, to?: 'GM' | 'ALL'): void {
    if (!this.hasToRead(event)) this.writing().saveEdited(this.line(), to);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.writing().stopEditing();
    } else if (event.key === 'Enter' && !event.shiftKey && this.isWide()) {
      event.preventDefault();
      // Who a new line is for is chosen with its buttons.
      if (!event.repeat && this.sign()) this.save(event);
    }
  }
}
