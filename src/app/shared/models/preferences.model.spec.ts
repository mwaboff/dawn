import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  DEFAULT_SHEET_LAYOUT,
  PREFERENCES_STORAGE_KEY,
  readStoredSheetLayout,
  resolveCardFace,
} from './preferences.model';

describe('resolveCardFace', () => {
  it.each([
    ['default', 'dark'],
    ['light', 'light'],
    ['dark', 'dark'],
  ] as const)('resolves %s to %s', (preference, face) => {
    expect(resolveCardFace(preference)).toBe(face);
  });
});

describe('readStoredSheetLayout', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('defaults to beta', () => {
    expect(DEFAULT_SHEET_LAYOUT).toBe('beta');
  });

  it('resolves to beta when nothing is stored', () => {
    expect(readStoredSheetLayout()).toBe('beta');
  });

  it('keeps a classic layout the user explicitly chose (marker true)', () => {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ sheetLayout: 'classic', sheetLayoutChosen: true }),
    );

    expect(readStoredSheetLayout()).toBe('classic');
  });

  it('keeps a beta layout the user explicitly chose (marker true)', () => {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ sheetLayout: 'beta', sheetLayoutChosen: true }),
    );

    expect(readStoredSheetLayout()).toBe('beta');
  });

  it('resolves a legacy unmarked classic to beta', () => {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ sheetLayout: 'classic' }));

    expect(readStoredSheetLayout()).toBe('beta');
  });

  it('resolves classic with marker false to beta', () => {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ sheetLayout: 'classic', sheetLayoutChosen: false }),
    );

    expect(readStoredSheetLayout()).toBe('beta');
  });

  it('only honours a marker that is exactly true', () => {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ sheetLayout: 'classic', sheetLayoutChosen: 'true' }),
    );

    expect(readStoredSheetLayout()).toBe('beta');
  });

  it('resolves to beta when the marker is present but the value is invalid', () => {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ sheetLayout: 'psychedelic', sheetLayoutChosen: true }),
    );

    expect(readStoredSheetLayout()).toBe('beta');
  });

  it('resolves to beta when the stored blob has no sheetLayout key', () => {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ density: 'condensed' }));

    expect(readStoredSheetLayout()).toBe('beta');
  });

  it('resolves to beta for an unrecognized stored value without a marker', () => {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ sheetLayout: 'psychedelic' }));

    expect(readStoredSheetLayout()).toBe('beta');
  });

  it('resolves to beta when the stored value is not an object', () => {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify('classic'));

    expect(readStoredSheetLayout()).toBe('beta');
  });

  it('resolves to beta for malformed JSON', () => {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, 'not-json{{');

    expect(readStoredSheetLayout()).toBe('beta');
  });
});
