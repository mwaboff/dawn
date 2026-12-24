import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, viewChild } from '@angular/core';

import { OpenId, ShownFight } from '../../shown-fight';
import { RunAdversaryBlock } from './components/run-adversary-block/run-adversary-block';
import { RunEnvironmentBlock } from './components/run-environment-block/run-environment-block';

/**
 * The stat block beside the roster, or two of them where there is room. On a small screen it takes the
 * roster's place, with a way back.
 */
@Component({
  selector: 'app-run-stage',
  templateUrl: './run-stage.html',
  styleUrl: './run-stage.css',
  imports: [RunAdversaryBlock, RunEnvironmentBlock],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunStage {
  readonly fight = input.required<ShownFight>();

  /** Back to the roster. */
  readonly closed = output<void>();

  private readonly place = computed(() => {
    const id = this.fight().openId();
    return id === undefined ? -1 : this.fight().ids().indexOf(id);
  });
  readonly hasPrevious = computed(() => this.place() > 0);
  readonly hasNext = computed(() => this.place() < this.fight().ids().length - 1);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly back = viewChild.required<ElementRef<HTMLElement>>('back');

  constructor() {
    // Another stat block is read from its top. Where there is room for two, each scrolls on its own, and a new one starts there.
    effect(() => {
      this.fight().openId();
      this.host.scrollTop = 0;
      afterNextRender(() => {
        // Where the page scrolls too, on a low window, the block may start above it.
        if (this.host.getBoundingClientRect().top < 0) this.host.scrollIntoView();
      }, { injector: this.injector });
    });
  }

  step(by: 1 | -1): void {
    this.fight().open(this.fight().ids()[this.place() + by]);
  }

  onKeep(id: OpenId, { currentTarget }: Event): void {
    this.fight().toggleKept(id);
    // A stat block that is no longer kept may close. The focus goes on to the one that stays.
    afterNextRender(() => {
      if (!(currentTarget as HTMLElement).isConnected) this.host.querySelector<HTMLElement>('.stage__keep')?.focus();
    }, { injector: this.injector });
  }

  focusBack(): void {
    this.back().nativeElement.focus();
  }
}
