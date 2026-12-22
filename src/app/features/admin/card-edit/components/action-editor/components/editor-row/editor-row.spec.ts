import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { RowDraft } from '../../utils/action-draft';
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

  async function setup() {
    announce.mockReset();
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [{ provide: LiveAnnouncer, useValue: { announce } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(Host);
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

  it('moves up and down, says where to, and keeps focus', async () => {
    const { host, button, press } = await setup();
    await press('Move step 2 up');
    await press('Move step 2 down');

    expect(host.moves).toEqual([-1, 1]);
    expect(announce.mock.calls.map(([text]) => text)).toEqual(['Step moved to place 1 of 3', 'Step moved to place 3 of 3']);
    expect(document.activeElement).toBe(button('Move step 2 down'));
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
