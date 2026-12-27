import { ChangeDetectionStrategy, Component, booleanAttribute, computed, inject, input, signal } from '@angular/core';

import { GmJournalIndex, GmJournalPage } from '../../../../models/journal-api.model';
import { ignoreHeldEnter } from '../../../../utils/double-click.utils';
import { Popover } from '../../../popover/popover';
import { JournalSharing } from '../../journal-sharing';
import { AudienceLabel } from '../audience-label/audience-label';
import { AudienceWindow } from '../audience-window/audience-window';
import { DeliberateTaps } from '../deliberate-taps';
import { nameOnPage } from '../describe-sharing';
import { PartSign } from '../part-readers';

/** Says who sees a page or a part of it. A tap opens the window that changes it. */
@Component({
  selector: 'app-journal-audience-control',
  imports: [AudienceLabel, AudienceWindow, Popover],
  template: `
    <button #opener type="button" class="who" [class.who--box]="isBox()" aria-haspopup="dialog" [attr.aria-expanded]="isOpen()"
      [attr.aria-label]="'Who sees ' + name() + ': ' + (isSaving() ? 'Saving' : sign().words)" (click)="isOpen.set(!isOpen())" (keydown)="ignoreHeldEnter($event)">
      <app-journal-audience-label [sign]="sign()" [hasWords]="hasWords()" [isSaving]="isSaving()" />
    </button>
    @if (isOpen()) {
      <app-popover [title]="'Who sees ' + name() + '?'" [origin]="opener" [startAtTitle]="true" (closed)="isOpen.set(false)">
        <app-journal-audience-window [sharing]="sharing()" [index]="index()" [page]="page()" [id]="id()" (closed)="isOpen.set(false)" />
      </app-popover>
    }
  `,
  styleUrl: './audience-control.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AudienceControl {
  readonly sharing = input.required<JournalSharing>();
  readonly index = input.required<GmJournalIndex>();
  readonly page = input.required<GmJournalPage>();
  /** The id of the page, or of a part of it. */
  readonly id = input.required<string>();
  readonly sign = input.required<PartSign>();
  readonly hasWords = input(true);
  /** With a frame, as a button among others. */
  readonly isBox = input(false, { transform: booleanAttribute });

  readonly isOpen = signal(false);
  readonly name = computed(() => nameOnPage(this.page(), this.id()));
  readonly isSaving = computed(() => this.sharing().isSaving(this.id(), this.page().id));
  readonly ignoreHeldEnter = ignoreHeldEnter;

  constructor() {
    // From now on it knows of every tap, so also of the one that opens the window.
    inject(DeliberateTaps);
  }
}
