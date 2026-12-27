---
globs:
  - "e2e/**"
  - "playwright.config.ts"
paths:
  - "e2e/**"
  - "playwright.config.ts"
trigger: glob
---

# End-to-End Tests (Playwright)

They run the built app in Edge against the real `core` on a real, empty Postgres: what a GM does on their screen, and what then arrives on the players' phones. The unit tests of `dawn` never see an answer of `core`, so these are the only ones that notice when the two don't fit together.

## Running them

`core` lies beside this repository, on the branch that belongs to yours, `JAVA_HOME` is set, and Postgres runs on 5432. Playwright starts and stops both servers itself, on ports 8088 and 4300, and Flyway builds the database.

```bash
# Once, in core. The database can be dropped and made again at any time.
docker compose exec postgres createdb -U postgres heartandfear_e2e

npm run e2e
npm run e2e -- -g "table"                              # the tests with this word in their name
npm run e2e -- --repeat-each 10                        # is a new one reliable?
npx playwright show-trace e2e-results/<test>/trace.zip # what each browser saw when one failed
```

`CORE_DIR`, `E2E_PORT`, `E2E_CORE_PORT` and `E2E_DB` change where it looks. A server that already runs on these ports is used as it is, also if it is an old one.

If `core` doesn't start, Playwright only says that it ended: the reason is in `target/e2e.log` in `core`, for example a missing database. What keeps `dawn` from starting stands among the lines marked `[WebServer]`.

## On GitHub

- Every pull request and every release runs them (`e2e.yml`). They take `core`'s branch with the name of the branch that the pull request goes into, or else `main`. So release `core` first when `dawn` needs something new of it.
- A failed test stops the release of `dawn`, as every job of `ci.yml` does. If a release can't wait, set the repository variable `E2E_MAY_FAIL` to `true`, and delete it afterwards: the tests still run, but stop nothing.
- The run keeps the report for a week, with a trace of each failed try and the log of `core`. This repository is public, so nothing real belongs in a test.

## Rules

1. **A new feature first adds a step to a test that is there.** It gets one of its own only if a fault would show a secret, lose a text or end an evening.
2. **At most ten tests and two minutes** on your own computer. For the eleventh, one goes or two become one. Everything else belongs in the unit tests.
3. **What the test is about goes over the screen**, everything before it through the API.
4. **Find things by role and name**, never by class. Words that two tests need stand once, in `support/evening.ts`.
5. **Tap with `person.tap`**, because the app ignores a tap right after another one, without a sign. No other fixed waits: wait for what appears.
6. **Each test makes its own evening** and counts on nothing from another.
7. **Whatever players must not get contains `SECRET`.** The evening looks for it in everything their browsers have heard. Show in the test that the rest did arrive, or it also passes when nothing does.
8. **An error in a console or a refused request fails the test.** One that breaks something on purpose names it with `expectFaults`.
9. **A test that fails now and then** is repaired in the same week or deleted.
10. **No test for two GMs acting at the same time.**
