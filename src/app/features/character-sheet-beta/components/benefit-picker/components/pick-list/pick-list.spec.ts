import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PickKey, PickList } from './pick-list';

describe('PickList', () => {
  let fixture: ComponentFixture<PickList>;
  let changes: PickKey[][];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PickList] });
    changes = [];
  });

  function draw(picks: number, picked: PickKey[] = []): HTMLInputElement[] {
    fixture = TestBed.createComponent(PickList);
    fixture.componentRef.setInput('heading', 'Choose');
    fixture.componentRef.setInput('items', [{ key: 'a', text: 'Ash' }, { key: 'b', text: 'Birch', detail: '+2' }, { key: 'c', text: 'Cedar' }]);
    fixture.componentRef.setInput('picks', picks);
    fixture.componentRef.setInput('picked', picked);
    fixture.componentInstance.pickedChange.subscribe(change => changes.push(change));
    fixture.detectChanges();
    return Array.from(fixture.nativeElement.querySelectorAll('input'));
  }

  it('picks one with radio buttons, replacing the last one', () => {
    const boxes = draw(1, ['a']);
    expect(boxes.map(({ type }) => type)).toEqual(['radio', 'radio', 'radio']);

    boxes[1].click();

    expect(changes).toEqual([['b']]);
  });

  it('adds and removes with checkboxes, and counts them', () => {
    const boxes = draw(2, ['a']);
    expect(fixture.nativeElement.textContent).toContain('1 of 2 chosen');

    boxes[1].click();
    boxes[0].click();

    expect(changes).toEqual([['a', 'b'], []]);
  });

  it('blocks the rest once enough are picked, but not taking one back', () => {
    expect(draw(2, ['a', 'b']).map(({ disabled }) => disabled)).toEqual([false, false, true]);
  });

  it('names the group and each row for a screen reader', () => {
    const boxes = draw(2);

    expect(fixture.nativeElement.querySelector('legend').textContent).toContain('Choose');
    expect(boxes[1].labels![0].textContent).toContain('Birch');
    expect(boxes[1].labels![0].textContent).toContain('+2');
  });
});
