import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { ModalShell } from '../../../../shared/components/modal-shell/modal-shell';
import { FormatTextPipe } from '../../../../shared/pipes/format-text.pipe';
import { BenefitQuestion, ChosenBenefits } from '../../models/card-action.model';
import { PickItem, PickKey, PickList } from './components/pick-list/pick-list';

/**
 * Asks which benefits to take from a card that gives them once, and for which Experiences. Opens
 * with the saved choice, so the player can correct it. Render it beside the cards, for the reason
 * `AmountPicker` gives.
 */
@Component({
  selector: 'app-benefit-picker',
  imports: [FormatTextPipe, ModalShell, PickList],
  templateUrl: './benefit-picker.html',
  styleUrls: ['../beta-dialog.css', './benefit-picker.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BenefitPicker {
  readonly cardName = input.required<string>();
  /** The card's own text. */
  readonly wording = input.required<string>();
  readonly question = input.required<BenefitQuestion>();

  readonly chosen = output<ChosenBenefits>();
  readonly cancelled = output<void>();

  protected readonly options = linkedSignal(() => this.question().chosen.options);
  protected readonly experienceIds = linkedSignal(() => this.question().chosen.experienceIds);

  protected readonly optionItems = computed<PickItem[]>(() =>
    this.question().options.map(({ key, text }) => ({ key, text })));

  /** The option picked that raises Experiences, if any. */
  protected readonly forExperiences = computed(() =>
    this.question().options.find(({ key, experienceCount }) => experienceCount > 0 && this.options().includes(key)));

  protected readonly experienceItems = computed<PickItem[]>(() =>
    this.question().experiences.map(({ id, description, modifier }) => ({
      key: id,
      text: description,
      detail: this.experienceIds().includes(id)
        ? `+${modifier} → +${modifier + (this.forExperiences()?.experienceBonus ?? 0)}`
        : `+${modifier}`,
    })));

  /** How many picks are still missing. */
  protected readonly missing = computed(() =>
    this.question().picks - this.options().length
      + (this.forExperiences()?.experienceCount ?? 0) - this.experienceIds().length);

  constructor() {
    const host: HTMLElement = inject(ElementRef).nativeElement;
    // The dialog picks its first control before the lists have drawn theirs, so it would be Cancel.
    afterNextRender(() => {
      const picked = host.querySelector<HTMLInputElement>('input:checked');
      (picked ?? host.querySelector('input'))?.focus();
    });
  }

  /** A different option can raise a different number of Experiences, so those are picked again. */
  protected pickOptions(keys: PickKey[]): void {
    this.options.set(keys.map(String));
    this.experienceIds.set([]);
  }

  protected pickExperiences(keys: PickKey[]): void {
    this.experienceIds.set(keys.map(Number));
  }

  protected save(): void {
    if (this.missing() === 0) this.chosen.emit({ options: this.options(), experienceIds: this.experienceIds() });
  }
}
