import {
  ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, model, output, signal, viewChild,
} from '@angular/core';

import { AddProgress, BestiaryMatch, BestiaryPick, BestiarySort, PointsLeftWith } from '../../bestiary.model';
import { BestiaryRow } from '../bestiary-row/bestiary-row';
import { scrollerAround, scrolls } from './scroller.utils';

/** Rows put on the page at a time. */
const ROW_BATCH = 60;

const SORTS: readonly { value: BestiarySort['by']; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'points', label: 'Cost' },
  { value: 'difficulty', label: 'Difficulty' },
  { value: 'hitPointMax', label: 'HP' },
  { value: 'stressMax', label: 'Stress' },
];

/** The rows with their column header: sorting, the open stat block, and moving around by keyboard. */
@Component({
  selector: 'app-bestiary-list',
  templateUrl: './bestiary-list.html',
  styleUrl: './bestiary-list.css',
  imports: [BestiaryRow],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Keys pressed on the buttons inside arrive here.
  host: { '(keydown)': 'onKeydown($event)', '(focusout)': 'onFocusOut($event)' },
})
export class BestiaryList {
  private readonly injector = inject(Injector);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  readonly entries = input.required<readonly BestiaryMatch[]>();
  readonly inFight = input.required<ReadonlyMap<number, number>>();
  readonly pointsLeftWith = input<PointsLeftWith>();
  readonly justAddedId = input<number | null>(null);
  readonly addProgress = input<ReadonlyMap<number, AddProgress>>();
  readonly noProgress: AddProgress = { onTheWay: 0, failed: 0, unknown: 0 };
  readonly sort = model.required<BestiarySort>();

  readonly picked = output<BestiaryPick>();
  /** The id in the row under the pointer or with focus. */
  readonly pointed = output<number | null>();
  /** Arrow up from the first row. */
  readonly searchEntered = output<void>();

  private readonly end = viewChild.required<ElementRef<HTMLElement>>('end');

  readonly sorts = SORTS;
  readonly sortDirection = computed(() => {
    const { by, descending } = this.sort();
    if (by === 'name') return descending ? 'Z to A' : 'A to Z';
    return descending ? 'highest first' : 'lowest first';
  });
  readonly openId = signal<number | null>(null);
  private readonly focusedId = signal<number | null>(null);

  /** Only the start of a long list is on the page, and more when it is scrolled to, so that filtering stays fast. */
  private readonly rowLimit = signal(ROW_BATCH);
  readonly rows = computed(() => this.entries().slice(0, this.rowLimit()));

  /** The rows are one tab stop, the one that had focus last. Arrow keys move between them. */
  readonly tabbableId = computed(() => {
    const focused = this.rows().find(({ adversary }) => adversary.id === this.focusedId());
    return (focused ?? this.rows()[0])?.adversary.id;
  });

  constructor() {
    effect(onCleanup => {
      if (this.rowLimit() >= this.entries().length) return;
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) this.rowLimit.update(limit => limit + ROW_BATCH);
      });
      observer.observe(this.end().nativeElement);
      onCleanup(() => observer.disconnect());
    });
  }

  focusFirst(): void {
    this.controls('name')[0]?.focus();
  }

  startAtTop(): void {
    this.rowLimit.set(ROW_BATCH);
    this.host.scrollTop = 0;
  }

  /** Pressing the same column again turns the order round. */
  onSort(by: BestiarySort['by']): void {
    const sort = this.sort();
    this.sort.set({ by, descending: sort.by === by ? !sort.descending : by !== 'name' });
    this.startAtTop();
  }

  /** Opening one stat block closes another, which may be above, so this keeps `control` where it was. */
  toggleRow(id: number, control: HTMLElement): void {
    const top = control.getBoundingClientRect().top;
    const listScrolled = scrolls(this.host);
    this.openId.update(openId => (openId === id ? null : id));

    afterNextRender(() => {
      const listScrolls = listScrolled || scrolls(this.host);
      const scroller = listScrolls ? this.host : scrollerAround(this.host);
      scroller.scrollTop += control.getBoundingClientRect().top - top;
      if (listScrolls && this.openId() === id) this.revealBlock(control);
    }, { injector: this.injector });
  }

  onRowFocus(id: number): void {
    this.focusedId.set(id);
    this.pointed.emit(id);
  }

  onFocusOut(event: FocusEvent): void {
    if (!this.host.contains(event.relatedTarget as Node | null)) this.pointed.emit(null);
  }

  onKeydown(event: KeyboardEvent): void {
    const control = event.target as HTMLElement;
    const openId = this.openId();
    if (event.key === 'Escape' && openId !== null) {
      // Only closes the stat block: a dialog around the list must stay open.
      event.stopPropagation();
      this.toggleRow(openId, control);
      return;
    }

    const kind = control.dataset['rowControl'];
    if (!kind || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();

    if (event.key === 'End') {
      this.rowLimit.set(Infinity);
      afterNextRender(() => this.controls(kind).at(-1)?.focus(), { injector: this.injector });
      return;
    }
    const controls = this.controls(kind);
    const index = controls.indexOf(control);
    if (event.key === 'ArrowUp' && index === 0) this.searchEntered.emit();
    else if (event.key === 'Home') controls[0].focus();
    else controls[event.key === 'ArrowDown' ? index + 1 : index - 1]?.focus();
  }

  /** The name or the Add button of every row, in order. */
  private controls(kind: string): HTMLElement[] {
    return Array.from(this.host.querySelectorAll<HTMLElement>(`[data-row-control=${kind}]`));
  }

  /** Scrolls down for a stat block that opened past the end of the list, as far as its row stays in view. */
  private revealBlock(control: HTMLElement): void {
    const view = this.host.getBoundingClientRect();
    const hiddenBelow = control.closest('li')!.getBoundingClientRect().bottom - view.bottom;
    const headerHeight = parseFloat(getComputedStyle(this.host).scrollPaddingTop) || 0;
    const roomAbove = control.getBoundingClientRect().top - view.top - headerHeight;
    this.host.scrollTop += Math.max(0, Math.min(hiddenBelow, roomAbove));
  }
}
