import { type Page } from '@playwright/test';
import { test, expect, type SectionEncounter } from '../../core';
import { MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { getEncounterObs } from '../../commands';
import { SectionFormPage, VISIT_PAGE_URL, addMedication } from '../../pages';

// section-tb-plan.xml: the Plan section ("Clinical assessment and plan") of the MDR-TB Baseline form. Sections: Drug resistant tuberculosis
// (bacteriological confirmation with a date, drug resistance, disease site tick boxes, DR-TB treatment plan, presumptive end date), HIV
// (HIV treatment plan), Malnutrition (tick boxes, complications, therapeutic nutrition plan), Other plan, lab orders, radiology orders,
// medications (order widget), and Disposition with a next assessment date. The form uses the HFE <submit> tag, so the Save button is
// `#buttons input.submitButton`, not #submit.
//
// DRAFT: first-guess selectors. Run it and fix what fails.
//
// Known bugs and expected behavior (LSO-243 testing, December 2026):
//   LSO-323  ticking Extra-pulmonary tuberculosis shows no field for the exact sites. TESTED below (test.fixme).
//   LSO-324  an X-ray order shows Expired right after saving, and X-ray orders also appear on the Lab Orders page. NOT tested here: the
//            order is made with the separate Order X-Ray form, which this draft does not cover.
//   Fixed by Ellen: the field under the HIV heading is now "HIV treatment plan", and "DR-TB treatment plan" appears once. TESTED below.
//   Expected behavior (not tested): the Profile of drug resistance field is not on the form (drug resistance is a lab result), WHO
//   registration group is set in the program widget, and ticking Plan boxes also lists them as diagnoses in the visit summary.
// Not covered here: lab orders, drug order revise or discontinue, and dispositions that need more fields (admission needs a ward).

const FORM = 'section-tb-plan.xml';
const SAVE = '#buttons input.submitButton';

test.describe('section-tb-plan', () => {
  let section: SectionEncounter;

  const open = async (page: Page, createSectionEncounter: (o: any) => Promise<SectionEncounter>) => {
    section = await createSectionEncounter({
      encounterTypeUuid: MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID,
      patient: { givenName: 'AutoTBPlan', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02' },
    });
    await page.goto(SectionFormPage.editUrl(FORM, section));
    await expect(page.locator(SAVE)).toBeVisible();
  };
  const textareaOf = (page: Page, sectionId: string) => page.locator(`#${sectionId} textarea`).first();
  const save = async (page: Page) => {
    await page.locator(SAVE).click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);
  };
  const obsDisplays = async (api: any) => (await getEncounterObs(api, section.encounter.uuid)).map((o) => o.display.toLowerCase());

  test('EDIT shows the sections of the plan and the Save and Cancel buttons', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    for (const id of ['tb-clinical-assessment', 'hiv-clinical-assessment', 'malnutrition-clinical-assessment', 'other-plan', 'test-orders', 'radiology-orders', 'drug-orders', 'disposition-section']) {
      await expect(page.locator(`#${id}`), id).toBeVisible();
    }
    await expect(page.locator('#buttons .cancel')).toBeVisible();
  });

  // Fixed in LSO-243: the HIV section used to repeat the "DR-TB treatment plan" label.
  test('the HIV section has an HIV treatment plan, and DR-TB treatment plan appears once', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await expect(page.locator('#hiv-clinical-assessment')).toContainText('HIV treatment plan');
    await expect(page.locator('#hiv-clinical-assessment')).not.toContainText('DR-TB treatment plan');
    await expect(page.getByText('DR-TB treatment plan', { exact: true })).toHaveCount(1);
  });

  test('bacteriological confirmation Yes shows the test date and No shows the clinical diagnosis date', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    const confirmation = page.locator('#confirmation');
    // The answers show as "yes" and "no" in lowercase: the form's answerCodes="yes,no" are not message codes, so they are shown as is.
    await confirmation.getByLabel(/^yes$/i).check();
    await expect(page.locator('#tbTestDate')).toBeVisible();
    await expect(page.locator('#tbDxDate')).toBeHidden();
    await confirmation.getByLabel(/^no$/i).check();
    await expect(page.locator('#tbDxDate')).toBeVisible();
    await expect(page.locator('#tbTestDate')).toBeHidden();
  });

  test('the disease site has four tick boxes', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    // sepsis, pulmonary TB, extra-pulmonary TB, disseminated TB
    await expect(page.locator('#tb-clinical-assessment input[type=checkbox]')).toHaveCount(4);
  });

  // LSO-323: ticking Extra-pulmonary TB reveals nothing. Intended behavior: a field for the exact sites. Adjust the selector to the field
  // once it exists, and remove test.fixme() when LSO-323 is done.
  test('Extra-pulmonary tuberculosis reveals a field for the exact sites (LSO-323)', async ({ page, createSectionEncounter }) => {
    test.fixme();
    await open(page, createSectionEncounter);
    const before = await page.locator('#tb-clinical-assessment input:visible, #tb-clinical-assessment textarea:visible').count();
    await page.locator('#tb-clinical-assessment input[type=checkbox]').nth(2).check(); // the third box is Extra-pulmonary TB
    const after = await page.locator('#tb-clinical-assessment input:visible, #tb-clinical-assessment textarea:visible').count();
    expect(after).toBeGreaterThan(before);
  });

  test('saves the plan texts, disease site and disposition, and reopening shows them', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await page.locator('#tb-clinical-assessment input[type=checkbox]').nth(1).check(); // pulmonary TB
    await textareaOf(page, 'tb-clinical-assessment').fill('Synthetic test: standard MDR regimen per protocol.');
    await textareaOf(page, 'hiv-clinical-assessment').fill('Synthetic test: continue ART, check viral load.');
    await textareaOf(page, 'malnutrition-clinical-assessment').fill('Synthetic test: therapeutic feeding.');
    await textareaOf(page, 'other-plan').fill('Synthetic test: other plan.');
    const active = page.locator('#disposition select').first().locator('option', { hasText: 'Active' }).first();
    await page.locator('#disposition select').first().selectOption(await active.getAttribute('value') as string);
    await save(page);

    const displays = await obsDisplays(api);
    const has = (s: string) => displays.some((d) => d.includes(s));
    expect(has('standard mdr regimen per protocol')).toBeTruthy();
    expect(has('continue art, check viral load')).toBeTruthy();
    expect(has('therapeutic feeding')).toBeTruthy();
    expect(has('other plan')).toBeTruthy();
    expect(has('disposition')).toBeTruthy();

    await page.goto(SectionFormPage.editUrl(FORM, section));
    await expect(textareaOf(page, 'tb-clinical-assessment')).toHaveValue('Synthetic test: standard MDR regimen per protocol.');
    await expect(textareaOf(page, 'hiv-clinical-assessment')).toHaveValue('Synthetic test: continue ART, check viral load.');
    await expect(textareaOf(page, 'malnutrition-clinical-assessment')).toHaveValue('Synthetic test: therapeutic feeding.');
    await expect(page.locator('#tb-clinical-assessment input[type=checkbox]').nth(1)).toBeChecked();
  });

  test('a medication ordered in the plan is saved as an active drug order', async ({ page, createSectionEncounter, api }) => {
    test.slow(); // the order widget is slow
    await open(page, createSectionEncounter);
    await addMedication(page, 'Levofloxacin');
    await save(page);

    const res = await api.get(`order?patient=${section.patient.uuid}&v=custom:(display,dateStopped)&limit=50`);
    expect(res.ok()).toBeTruthy();
    const orders = (await res.json()).results as Array<{ display: string; dateStopped: string | null }>;
    expect(orders.some((o) => o.display.toLowerCase().includes('levofloxacin') && o.dateStopped === null)).toBeTruthy();
  });
});
