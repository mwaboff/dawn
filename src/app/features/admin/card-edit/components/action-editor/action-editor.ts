import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FeatureType } from '../../../../../shared/models/feature-type.model';
import { ActionDrafts } from '../../services/action-drafts.service';
import { ActionForm } from './components/action-form/action-form';
import { FeatureDraft } from './utils/feature-draft';

/** The actions of one saved domain feature. The card's own Save button saves them. */
@Component({
  selector: 'app-action-editor',
  templateUrl: './action-editor.html',
  styleUrl: './action-editor.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionForm],
})
export class ActionEditor implements OnInit {
  private readonly drafts = inject(ActionDrafts);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly featureId = input.required<number>();
  /** The type chosen in the feature's form, which may not be saved yet. */
  readonly featureType = input.required<FeatureType>();
  readonly saving = input(false);

  readonly draft = signal<FeatureDraft | null>(null);
  readonly typeWarning = computed(() => this.featureType() !== 'DOMAIN' && !!this.draft()?.keptActions().length);

  constructor() {
    effect(() => {
      const draft = this.draft();
      if (!draft?.needsAttention()) return;
      draft.needsAttention.set(false);
      this.focus('[aria-invalid="true"]', '.notice');
    });
  }

  ngOnInit(): void {
    this.draft.set(this.drafts.open(this.featureId()));
  }

  onRetry(): void {
    this.drafts.load(this.featureId());
  }

  /** The buttons that answer the notice go away with it. */
  onKeepMine(draft: FeatureDraft): void {
    draft.keepMine();
    this.focus('.actions__title');
  }

  onTakeTheirs(draft: FeatureDraft): void {
    draft.takeTheirs();
    this.focus('.actions__title');
  }

  onAddAction(draft: FeatureDraft): void {
    const action = draft.addAction();
    this.focus(`#action-${action.key}-actionType`);
  }

  /** Moves focus to the first selector that finds something, clear of the bars at the top of the page. */
  private focus(...selectors: string[]): void {
    afterNextRender(() => {
      const root = this.host.nativeElement;
      const target = selectors.map(selector => root.querySelector<HTMLElement>(selector)).find(found => found);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'center' });
    }, { injector: this.injector });
  }
}
