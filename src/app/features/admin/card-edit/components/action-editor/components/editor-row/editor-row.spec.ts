import { Component, Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { RowDraft, movedRow } from '../../utils/action-draft';
import { EditorRow } from './editor-row';

class Row extends RowDraft {}

@Component({
  template: `
    <app-editor-row
      noun="Step" heading="Light the lamp" removedNote="Players lose it."
      [row]="row" [position]="position()" [count]="3" (moved)="moves.push($event)"
    >
      <ng-container row-summary>Button: Light</ng-container>
      <p class="content">Fields</p>
    </app-editor-row>
  `,
  imports: [EditorRow],
})
class Host {
  readonly row = new Row();
  readonly position = signal(2);
  readonly moves: number[] = [];
}

describe('EditorRow', () => {
  const announce = vi.fn();

  async function setup<T = Host>(hostType = Host as Type<unknown> as Type<T>) {
    announce.mockReset();
    await TestBed.configureTestingModule({
      imports: [hostType],
      providers: [{ provide: LiveAnnouncer, useValue: { announce } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(hostType);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const button = (name: string) => [...el.querySelectorAll('button')]
      .find(b => (b.getAttribute('aria-label') ?? b.textContent!).includes(name))!;
    const press = async (name: string) => {
      button(name).focus();
      button(name).click();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { host: fixture.componentInstance, fixture, el, button, press };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('opens and closes its content', async () => {
    const { el, button, press } = await setup();
    expect(el.querySelector('.content')).toBeNull();
    expect(button('Light the lamp').getAttribute('aria-expanded')).toBe('false');

    await press('Light the lamp');
    expect(el.querySelector('.content')).toBeTruthy();
    expect(button('Light the lamp').getAttribute('aria-expanded')).toBe('true');
  });

  describe('in a list', () => {
    const scrollIntoView = vi.fn();

    @Component({
      template: `
        @for (row of rows(); track row.key) {
          <app-editor-row
            noun="Step" heading="Row" [row]="row" [position]="$index + 1" [count]="3" (moved)="move(row, $event)"
          />
        }
      `,
      imports: [EditorRow],
    })
    class ListHost {
      readonly first = new Row();
      readonly rows = signal([this.first, new Row(), new Row()]);
      move(row: Row, by: -1 | 1): void {
        this.rows.update(rows => movedRow(rows, row, by));
      }
    }

    beforeEach(() => {
      scrollIntoView.mockReset();
      // jsdom has no layout, so it leaves this method out.
      HTMLElement.prototype.scrollIntoView = scrollIntoView;
    });
    afterEach(() => Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView'));

    it.each([[['down', 'down']], [['down', 'down', 'up', 'up']]])(
      'keeps focus on the pressed button and brings it into view when moved %s',
      async directions => {
        const { host, press } = await setup(ListHost);
        let place = 1;
        for (const direction of directions) {
          await press(`Move step ${place} ${direction}`);
          place += direction === 'down' ? 1 : -1;

          expect(host.rows().indexOf(host.first)).toBe(place - 1);
          expect(document.activeElement?.getAttribute('aria-label')).toBe(`Move step ${place} ${direction}`);
          expect(announce).toHaveBeenLastCalledWith(`Step moved to place ${place} of 3`);
          expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'center' });
          expect(scrollIntoView.mock.contexts.at(-1)).toBe(document.activeElement);
        }
      },
    );
  });

  it('cannot move past the ends, but keeps the button focusable', async () => {
    const { host, fixture, button, press } = await setup();
    host.position.set(1);
    fixture.detectChanges();
    expect(button('Move step 1 up').getAttribute('aria-disabled')).toBe('true');
    expect(button('Move step 1 up').disabled).toBe(false);

    await press('Move step 1 up');
    expect(host.moves).toEqual([]);
  });

  it('leaves a notice with Undo when removed, and moves focus along', async () => {
    const { host, el, button, press } = await setup();
    await press('Remove step 2');
    expect(host.row.removed()).toBe(true);
    expect(el.textContent!.replace(/\s+/g, ' ')).toContain('Light the lamp is removed when you save. Players lose it.');
    expect(document.activeElement).toBe(button('Undo'));

    await press('Undo');
    expect(host.row.removed()).toBe(false);
    expect(document.activeElement).toBe(button('Light the lamp'));
  });
});
