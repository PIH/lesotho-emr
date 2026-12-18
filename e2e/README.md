# End-to-end tests (Lesotho)

Playwright tests for the Lesotho HTML forms. The layout follows `pihsl-emr/e2e` (`core/`, `commands/`, `pages/`, `specs/`): the fixtures (`test`, patient and visit creation, cleanup) and the page objects come from `@pih/pihemr-e2e` (pihemr `e2e/`), configured for this site in `core/site.ts`.

**Status:** the specs were written from the form XML and from manual testing of LSO-243 (tracked in LSO-303). All 30 tests run green on kol-ci (27 pass, 3 are `test.fixme()` for known form bugs).

## Running locally (VS Code)

Needs Node.js 22+ (`nvm use`) and the **Playwright Test for VS Code** extension.

```bash
cd e2e
npm install
npx playwright install chromium
cp .env.example .env    # then edit: server URL, your user, and the identifier type uuid (see below)
npx playwright test
```

Use a server with **test data only** (kol-ci). The specs create their own synthetic patients ("AutoTB Tester") and void them afterwards. They log in as the user in `.env` and write to the server.

Before the first run, set `E2E_PATIENT_IDENTIFIER_TYPE_UUID` in `.env`: the uuid of the "EMR ID" identifier type on the server (`GET <server>/openmrs/ws/rest/v1/patientidentifiertype?q=EMR`). The lesotho-emr config holds only a placeholder for it.

Run a few specs while iterating: `npx playwright test specs/section-tb-history`.

## Forms tested

| Spec | Form | Encounter type |
|---|---|---|
| `specs/section-tb-history` | `section-tb-history.xml` (MDR-TB Baseline, History). `test.fixme()` for LSO-322 | `f48a79ff-d0ea-4ee2-8c4b-71b4a6e6ebe8` |
| `specs/section-exam` | `section-exam.xml` (Exam). `test.fixme()` for LSO-320 | same |
| `specs/section-dx` | `section-dx.xml` (Diagnosis, shared from pihemr; `@pih/pihemr-e2e` may already cover it) | same |
| `specs/section-tb-plan` | `section-tb-plan.xml` (Plan). `test.fixme()` for LSO-323; LSO-324 (X-ray order Expired) is not covered | same |
| `specs/mdr-tb-baseline-flow` | History, Exam, Diagnosis and Plan saved on one encounter | same |

The exam systems (General Exam, Cardio, ...) are collapsed until their heading is clicked: the Exam specs open each one before ticking.

## Known form bugs

A test for behaviour that is currently broken asserts the **intended** behaviour and is marked `test.fixme()` with the finding id (the Jira key of the bug, for example LSO-322). It is skipped, so the run stays green. Remove the marker when the form is fixed. Temporarily change `test.fixme()` to `test.fail()` to check whether a bug is still there.
