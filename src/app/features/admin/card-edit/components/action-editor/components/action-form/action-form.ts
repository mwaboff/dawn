import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { focusAfterRender } from '../../../../../../../shared/utils/focus.utils';
import { ACTION_TYPE_LABELS } from '../../schema/action-schema';
import { ActionDraft } from '../../utils/action-draft';
import { EditorRow } from '../editor-row/editor-row';
import { SchemaFields } from '../schema-fields/schema-fields';
import { StepForm } from '../step-form/step-form';

@Component({
  selector: 'app-action-form',
  templateUrl: './action-form.html',
  styleUrl: './action-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EditorRow, SchemaFields, StepForm],
})
export class ActionForm {
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly action = input.required<ActionDraft>();
  readonly position = input.required<number>();
  readonly count = input.required<number>();

  readonly moved = output<-1 | 1>();

  readonly idPrefix = computed(() => `action-${this.action().key}-`);
  readonly heading = computed(() => {
    const { actionType, label } = this.action().request();
    const kind = ACTION_TYPE_LABELS[actionType];
    return label ? `${kind}: ${label}` : kind;
  });
  /** An action that was never saved has nothing of the players' to lose. */
  readonly removedNote = computed(() =>
    this.action().id() === undefined ? '' : 'What players have saved for it, such as spent uses, is deleted too.');

  onAddStep(): void {
    const step = this.action().addStep();
    focusAfterRender(() => this.find(`#step-${step.key}-stepType`), this.injector);
  }

  private find(selector: string): ElementRef<HTMLElement> | undefined {
    const element = this.host.nativeElement.querySelector<HTMLElement>(selector);
    return element ? new ElementRef(element) : undefined;
  }
}
