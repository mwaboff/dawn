import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DICE_TYPES } from '../../../../models/dice-roller.model';
import { DieShape } from './die-shape';

describe('DieShape', () => {
  let fixture: ComponentFixture<DieShape>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DieShape] });
    fixture = TestBed.createComponent(DieShape);
  });

  it('labels the die with its size', () => {
    fixture.componentRef.setInput('type', 'd8');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('text').textContent).toBe('d8');
  });

  it('shows the rolled number instead of the size', () => {
    fixture.componentRef.setInput('type', 'd8');
    fixture.componentRef.setInput('value', 5);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('text').textContent).toBe('5');
  });

  it('leaves the face blank for a null value', () => {
    fixture.componentRef.setInput('type', 'd8');
    fixture.componentRef.setInput('value', null);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('text').textContent).toBe('');
  });

  it('draws a different silhouette for every die size', () => {
    const paths = DICE_TYPES.map(type => {
      fixture.componentRef.setInput('type', type);
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('path').getAttribute('d');
    });

    expect(new Set(paths).size).toBe(DICE_TYPES.length);
  });

  it.each([['hope', true, false], ['fear', false, true], [undefined, false, false]] as const)(
    'is coloured as a Duality Die only when asked (%s)',
    (tone, isHope, isFear) => {
      fixture.componentRef.setInput('type', 'd12');
      fixture.componentRef.setInput('tone', tone);
      fixture.detectChanges();

      const { classList } = fixture.nativeElement;
      expect([classList.contains('is-hope'), classList.contains('is-fear')]).toEqual([isHope, isFear]);
    },
  );

  it('is hidden from screen readers', () => {
    fixture.componentRef.setInput('type', 'd8');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
  });
});
