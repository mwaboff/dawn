import { describe, expect, it } from 'vitest';
import { safeReturnPath } from './return-path.utils';

describe('safeReturnPath', () => {
  const filters = encodeURIComponent(JSON.stringify({ tier: 2, isOfficial: true }));

  it.each([
    '/reference',
    '/reference?q=fire&type=ADVERSARY&page=2',
    `/reference?type=WEAPON&filters=${filters}`,
    '/reference?q=https:%2F%2Fexample.com',
    '/reference?q=//example.com',
    '/reference#results',
    '/items/weapon/7/edit',
    '/authors',
  ])('keeps %s', path => {
    expect(safeReturnPath(path)).toBe(path);
  });

  it.each([
    '//evil.example',
    '///evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/\\/evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    ' //evil.example',
    '/reference//evil.example',
    '/.//evil.example',
    '/..//evil.example',
    '/reference/..//evil.example',
    'https://evil.example',
    'https:evil.example',
    'https:/evil.example',
    'HTTPS://evil.example',
    'javascript:alert(1)',
    'data:text/html,hi',
    'evil.example',
    '@evil.example',
    '/@evil.example',
    '%2F%2Fevil.example',
    '/%2Fevil.example',
    '/%2F%2Fevil.example',
    '/%5Cevil.example',
    '/%5cevil.example',
    '/%252Fevil.example',
    '/%09/evil.example',
    '/reference\n//evil.example',
    '/(popup:reference)',
  ])('refuses %j', path => {
    expect(safeReturnPath(path)).toBeNull();
  });

  it.each(['/auth', '/auth?returnTo=/auth', '/auth/callback', '/auth#top', '/choose-username', '/choose-username?returnTo=/reference', '/%61uth'])(
    'refuses %s, where the visitor just signed in',
    path => {
      expect(safeReturnPath(path)).toBeNull();
    },
  );

  it.each([null, '', '/', '?q=fire', 'reference'])('refuses %j', path => {
    expect(safeReturnPath(path)).toBeNull();
  });
});
