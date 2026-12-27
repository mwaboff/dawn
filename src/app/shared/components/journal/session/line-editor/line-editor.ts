import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';

import { isSecondClick } from '../../../../utils/double-click.utils';
import { EVERYONE, GM_ONLY } from '../../audience/audience-changes';
import { AudienceLabel } from '../../audience/audience-label/audience-label';
import { AudienceMark } from '../../audience/audience-mark';
import { DeliberateTaps } from '../../audience/deliberate-taps';
import { PartSign } from '../../audience/part-readers';
import { LineBox } from '../line-box/line-box';
import { GmLine, SessionWriting } from '../session-writing';

/** One line of a session while the GM changes it. A new one that couldn't be saved can still get other readers. */
@Component({
  selector: 'app-journal-line-editor',
  imports: [AudienceLabel, AudienceMark, LineBox],
  template: `
    <app-journal-line-box label="Change this line" [value]="writing().edited()?.text ?? ''" (typed)="writing().typeEdited($event)" (keydown)="onKey($event)" />
    @if (isAsking()) {
      <div class="buttons" role="group" aria-label="Delete this line?">
        <button type="button" class="journal-link" (click)="isAsking.set(false)">Keep it</button>
        <p>Delete this line?</p>
        <button type="button" class="btn btn--danger" (click)="remove($event)">Delete</button>
      </div>
    } @else {
      <div class="buttons">
        <button type="button" class="journal-link delete" (click)="isAsking.set(true)">Delete</button>
        @if (sign(); as sign) {
          <app-journal-audience-label [sign]="sign" />
        }
        <button type="button" class="journal-link cancel" (click)="writing().stopEditing()">Cancel</button>
        @if (sign()) {
          <button type="button" class="btn btn--primary" [disabled]="isBlank()" (click)="writing().saveEdited(line())">Save</button>
        } @else {
          <span class="who">
            <button type="button" class="btn btn--secondary" [disabled]="isBlank()" (click)="writing().saveEdited(line(), 'GM')">
              <app-journal-audience-mark aria-hidden="true" [audience]="gmOnly" />GM only
            </button>
            <button type="button" class="btn btn--secondary" [disabled]="isBlank()" (click)="share($event)">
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
    p { flex: 1; text-align: right; }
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

  private readonly box = viewChild.required(LineBox);
  protected readonly isAsking = signal(false);
  protected readonly isBlank = computed(() => !this.writing().edited()?.text.trim());
  protected readonly everyone = EVERYONE;
  protected readonly gmOnly = GM_ONLY;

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
    if (!isSecondClick(event) && !this.taps.isHasty(event)) this.writing().deleteEdited(this.line());
  }

  protected share(event: MouseEvent): void {
    if (!isSecondClick(event) && !this.taps.isHasty(event)) this.writing().saveEdited(this.line(), 'ALL');
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.writing().stopEditing();
    } else if (event.key === 'Enter' && !event.shiftKey && this.isWide()) {
      event.preventDefault();
      // Who a new line is for is chosen with its buttons.
      if (!event.repeat && this.sign()) this.writing().saveEdited(this.line());
    }
  }
}
