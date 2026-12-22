import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { OpenCutCard } from './open-cut-card.directive';

@Component({
  imports: [OpenCutCard],
  template: `
    <div appOpenCutCard>
      @for (name of ['one', 'two']; track name) {
        <app-entity-card [attr.id]="name">
          <button type="button" class="entity-card__header--interactive" (click)="opened.push(name)">Expand</button>
          <p class="text"></p>
          <div class="entity-card__fade"></div>
        </app-entity-card>
      }
    </div>
  `,
  // Stands in for EntityCard, whose fade only renders when a real browser measures an overflow.
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class TestHost {
  opened: string[] = [];
}

describe('OpenCutCard', () => {
  let fixture: ComponentFixture<TestHost>;
  const click = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!.click();

  beforeEach(() => {
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  it('opens the card whose cut-off end is clicked, and no other', () => {
    click('#two .entity-card__fade');

    expect(fixture.componentInstance.opened).toEqual(['two']);
  });

  it('ignores clicks elsewhere on the card', () => {
    click('#one .text');

    expect(fixture.componentInstance.opened).toEqual([]);
  });

  it('does not open the card twice when the header itself is clicked', () => {
    click('#one .entity-card__header--interactive');

    expect(fixture.componentInstance.opened).toEqual(['one']);
  });
});
