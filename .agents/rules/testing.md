---
globs:
  - "src/**/*.ts"
paths:
  - "src/**/*.ts"
trigger: glob
---

# Testing Standards (Vitest + Angular)

The tests that run the app with the real server have rules of their own: `.agents/rules/e2e.md`.

## Setup
- Use Vitest with `TestBed.configureTestingModule()`
- Import standalone components directly in test configuration
- Test files: `{feature}.spec.ts` alongside source files

## Requirements
- All new or modified code must have tests
- All tests must pass before completion
- Target high coverage on logic paths; skip trivial getters/configs

## Shared helpers
Look in `shared/testing/` before writing a stand-in or a finder. For the Journal: `FakeJournalServer` (provide it as `JournalService`), `fakeJournalLive()` (as `JournalLive`), `button(name)` and `hasButton(name)` in `journal-screen.ts`, clicks with a time in `clicks.ts`. `button` fails if several have the name: say which one you mean with its second argument.

## Structure
- **Arrange-Act-Assert** pattern in every test
- One logical assertion per test
- Descriptive test names explaining the behavior tested

## What to Test
- Component creation and rendering
- Signal state changes and computed derivations
- Form validation (valid, invalid, edge cases)
- Service methods (success and error paths)
- User interactions (clicks, input, keyboard)
- Conditional rendering (`@if` / `@for` outcomes)

## Edge Cases to Cover
- Null/undefined inputs
- Empty strings and arrays
- Boundary values (min/max)
- Error responses (401, 404, 500)

## When Extracting Components

When refactoring extracts a child component from a parent:
- Move tests that directly test the extracted behavior into the child's spec file
- Parent tests should verify the child component renders (exists in DOM) and receives correct inputs
- Do NOT duplicate assertions — if the child spec tests feature rendering, the parent spec should NOT also test feature rendering details
- Run `npm run test:run` after each extraction to catch broken selectors or missing imports

## Commands
```bash
npm run test:only -- src/app/feature/   # Run tests for a specific feature
npm run test:run                        # Run all tests once
npm run test:coverage                   # Coverage report
```
