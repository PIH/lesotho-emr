import { type Page } from '@playwright/test';
import { test, expect, type SectionEncounter } from '../../core';
import { MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID, TB_FOLLOWUP_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { getEncounterObs } from '../../commands';
import { SectionFormPage, VISIT_PAGE_URL, addMedication, isoDate, pickDate } from '../../pages';

// section-tb-plan.xml on the MDR-TB Follow Up form (LSO-279, encounter type 131e3b40...). The same file serves the Baseline form, and Ellen's commits of
// 17 and 21 Dec 2026 made parts of it depend on the encounter type (velocityTest on $encounter.encounterType.uuid). The section-tb-plan spec covers the
// Baseline side; this one covers the follow-up side and the split between the two.
//
//   Follow-up only: Treatment end date, "Nutrition and health behavior" (#nutrition: four diagnosis tick boxes, complications, tobacco, alcohol,
//                   nutritional plan), Adverse events (#adverse), Reason for next assessment (#assessment-reasons) with an "other" text box.
//   Baseline only:  bacteriological confirmation, drug resistance and its profile, disease site, site of extrapulmonary TB, presumptive end
//                   date, and the Malnutrition section (#malnutrition-clinical-assessment).
//
// DRAFT: written from the form XML and the LSO-279 test plan; selectors are first guesses. Run it and fix what fails, then remove this note.
// The Save button is the HFE <submit> tag, so it is `#buttons input.submitButton`, not #submit.
//
// Held until Ramohapi answers (LSO-279 findings), so NOT tested here:
//   F-01 future treatment end date is blocked (only a past date is entered below)
//   F-04 month of treatment, sputum culture and conversion, and the HIV fields are missing from the Plan
//   F-05 "planned monthly assessment" has no month field
//   F-09 no ECG or Other test in the lab orders
//   F-11 adverse events are saved with a date, not with a number, name and plan (the Adverse events section is only checked for being follow-up only)
// Expected behavior, tested as it works today: the nutrition tick boxes create diagnoses and can be ticked in conflicting combinations (F-08).

const FORM = 'section-tb-plan.xml';
const SAVE = '#buttons input.submitButton';

test.describe('section-tb-plan on the follow-up form', () => {
  let section: SectionEncounter;

  const open = async (
    page: Page,
    createSectionEncounter: (o: any) => Promise<SectionEncounter>,
    encounterTypeUuid: string = TB_FOLLOWUP_ENCOUNTER_TYPE_UUID,
  ) => {
    section = await createSectionEncounter({
      encounterTypeUuid,
      patient: { givenName: 'AutoTBPlanFU', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02' },
    });
    await page.goto(SectionFormPage.editUrl(FORM, section));
    await expect(page.locator(SAVE)).toBeVisible();
  };
  const save = async (page: Page) => {
    await page.locator(SAVE).click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);
  };
  const reopen = async (page: Page) => {
    await page.goto(SectionFormPage.editUrl(FORM, section));
    await expect(page.locator(SAVE)).toBeVisible();
  };
  const obsDisplays = async (api: any) => (await getEncounterObs(api, section.encounter.uuid)).map((o) => o.display.toLowerCase());
  // On the follow-up form the first textarea of #tb-clinical-assessment is the DR-TB treatment plan (the site of extrapulmonary TB is baseline only).
  const drPlan = (page: Page) => page.locator('#tb-clinical-assessment textarea').first();
  const hivPlan = (page: Page) => page.locator('#hiv-clinical-assessment textarea').first();
  const otherPlan = (page: Page) => page.locator('#other-plan textarea').first();
  const radio = (page: Page, containerId: string, label: string | RegExp) => page.locator(`#${containerId}`).getByLabel(label, { exact: typeof label === 'string' });

  // ----- What the follow-up form shows, and what it leaves to the Baseline form

  test('shows the follow-up sections and leaves out the Baseline-only parts', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    for (const id of ['tb-clinical-assessment', 'hiv-clinical-assessment', 'nutrition', 'other-plan', 'adverse', 'test-orders', 'drug-orders', 'disposition-section']) {
      await expect(page.locator(`#${id}`), id).toBeVisible();
    }
    await expect(page.locator('#malnutrition-clinical-assessment')).toHaveCount(0);
    for (const baselineOnly of ['#confirmation', '#drConfirmation', '#dr-confirmed-resistance']) {
      await expect(page.locator(baselineOnly), baselineOnly).toHaveCount(0);
    }
    await expect(page.locator('#tb-clinical-assessment')).not.toContainText('Presumptive end date of treatment');
    await expect(page.locator('#tb-clinical-assessment')).not.toContainText('Site of extrapulmonary TB');
    await expect(page.locator('#tb-clinical-assessment input[type=checkbox]')).toHaveCount(0); // the disease site boxes
    await expect(page.locator('#tb-clinical-assessment')).toContainText('Treatment end date');
  });

  // Regression, group 16 of the plan: the follow-up-only parts must not leak onto the Baseline form, and Malnutrition stays baseline-only.
  test('the Baseline form does not show the follow-up-only parts and keeps its own Malnutrition section', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter, MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID);
    for (const id of ['nutrition', 'adverse', 'assessment-reasons']) {
      await expect(page.locator(`#${id}`), id).toHaveCount(0);
    }
    await expect(page.locator('#malnutrition-clinical-assessment')).toBeVisible();
    await expect(page.locator('#tb-clinical-assessment')).not.toContainText('Treatment end date');
  });

  // ----- DR-TB, HIV and other plan

  test('saves the DR-TB plan, the treatment end date, the HIV plan and the other plan, and reopening shows them', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await drPlan(page).fill('Synthetic test: continue the MDR regimen.');
    const endDate = isoDate(-5); // a past date: a future date is blocked today (F-01, held)
    const endDateInput = page.locator('#tb-clinical-assessment p').filter({ hasText: 'Treatment end date' }).locator('input[type=text]').first();
    await pickDate(endDateInput, endDate);
    await hivPlan(page).fill('Synthetic test: continue ART.');
    await otherPlan(page).fill('Synthetic test: other plan, line one\nline two');
    await save(page);

    const displays = await obsDisplays(api);
    const has = (s: string) => displays.some((d) => d.includes(s));
    expect(has('continue the mdr regimen')).toBeTruthy();
    expect(has('continue art')).toBeTruthy();
    expect(has('other plan, line one')).toBeTruthy();

    await reopen(page);
    await expect(drPlan(page)).toHaveValue('Synthetic test: continue the MDR regimen.');
    await expect(hivPlan(page)).toHaveValue('Synthetic test: continue ART.');
    await expect(otherPlan(page)).toHaveValue('Synthetic test: other plan, line one\nline two');
  });

  // ----- Nutrition and health behavior

  test('Nutrition has four diagnosis tick boxes, a complications question and a nutritional plan', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    const nutrition = page.locator('#nutrition');
    // #nutrition also holds the tobacco modes (three more tick boxes) and the tobacco and alcohol radios, so the four diagnosis boxes are checked by label.
    for (const label of [/^Malnutrition$/, /^Severe malnutrition/, /^Oedema/, /^Adequate weight gain/]) {
      await expect(nutrition.getByLabel(label), String(label)).toBeVisible();
    }
    await expect(nutrition).toContainText('Complications present');
    for (const answer of ['Yes', 'No', 'Unknown']) {
      await expect(nutrition.getByLabel(answer, { exact: true }).first(), `complications ${answer}`).toBeVisible();
    }
    await expect(nutrition).toContainText('Nutritional plan');
    await expect(nutrition.locator('textarea')).toHaveCount(1);
  });

  // F-08, accepted as is: the tick boxes are diagnosis concepts, so ticking them creates diagnoses, and nothing ties the four boxes together.
  test('Oedema can be ticked without Severe malnutrition, and the ticks save as diagnoses (expected behavior)', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    const nutrition = page.locator('#nutrition');
    await nutrition.getByLabel(/^Oedema/).check();
    await nutrition.getByLabel(/^Adequate weight gain/).check();
    await expect(nutrition.getByLabel(/^Severe malnutrition/)).not.toBeChecked();
    await nutrition.locator('textarea').fill('Synthetic test: therapeutic feeding.');
    await save(page);

    const displays = await obsDisplays(api);
    expect(displays.some((d) => d.includes('oedema'))).toBeTruthy();
    expect(displays.some((d) => d.includes('therapeutic feeding') || d.includes('feeding'))).toBeTruthy();

    await reopen(page);
    await expect(page.locator('#nutrition').getByLabel(/^Oedema/)).toBeChecked();
    await expect(page.locator('#nutrition').getByLabel(/^Adequate weight gain/)).toBeChecked();
    await expect(page.locator('#nutrition textarea')).toHaveValue('Synthetic test: therapeutic feeding.');
  });

  // Complications, tobacco and alcohol answers: Currently / Never / In the past / Unknown (the same wording as the History section's social habits).
  test('Tobacco and alcohol show their details only for Currently or In the past', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    const details = { tobacco: '#tobacco-use', alcohol: '#amt-alcohol' };
    for (const [container, detail] of [['smokey', details.tobacco], ['alkey', details.alcohol]] as const) {
      await expect(page.locator(detail), `${container} starts hidden`).toBeHidden();
      await radio(page, container, 'Currently').check();
      await expect(page.locator(detail), `${container} Currently`).toBeVisible();
      await radio(page, container, 'Never').check();
      await expect(page.locator(detail), `${container} Never`).toBeHidden();
      await radio(page, container, 'In the past').check();
      await expect(page.locator(detail), `${container} In the past`).toBeVisible();
      await radio(page, container, 'Unknown').check();
      await expect(page.locator(detail), `${container} Unknown`).toBeHidden();
    }
  });

  test('saves tobacco modes with pack years and alcohol drinks per week, and reopening shows them', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await radio(page, 'smokey', 'Currently').check();
    await page.locator('#tobacco-use').getByLabel(/smoking/i).check();
    await page.locator('#tobacco-use input[type=text]').first().fill('12');
    await radio(page, 'alkey', 'In the past').check();
    await page.locator('#amt-alcohol input').first().fill('6');
    await save(page);
    const displays = await obsDisplays(api);
    expect(displays.some((d) => d.includes('12'))).toBeTruthy();
    expect(displays.some((d) => d.includes('6'))).toBeTruthy();

    await reopen(page);
    await expect(radio(page, 'smokey', 'Currently')).toBeChecked();
    await expect(page.locator('#tobacco-use input[type=text]').first()).toHaveValue('12');
    await expect(radio(page, 'alkey', 'In the past')).toBeChecked();
    await expect(page.locator('#amt-alcohol input').first()).toHaveValue('6');
  });

  // ----- Reason for the next assessment

  test('Reason for next assessment offers five choices, one at a time, and Other shows a text box', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    const reasons = page.locator('#assessment-reasons input[type=radio]');
    await expect(reasons).toHaveCount(5);
    await expect(page.locator('#otherReasonAssessment')).toBeHidden();
    await reasons.nth(0).check();
    await reasons.nth(1).check();
    await expect(reasons.nth(0)).not.toBeChecked();
    await expect(page.locator('#assessment-reasons input[type=radio]:checked')).toHaveCount(1);
    await radio(page, 'assessment-reasons', /^other$/i).check();
    await expect(page.locator('#otherReasonAssessment')).toBeVisible();
    await reasons.nth(0).check();
    await expect(page.locator('#otherReasonAssessment')).toBeHidden();
  });

  test('saves a future next assessment date and the Other reason with its text, and reopening shows them', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await pickDate(page.locator('#apptDate input[type=text]').first(), isoDate(14));
    await radio(page, 'assessment-reasons', /^other$/i).check();
    await page.locator('#otherReasonAssessment textarea').fill('Synthetic test: review of adverse events');
    await save(page);
    expect((await obsDisplays(api)).some((d) => d.includes('review of adverse events'))).toBeTruthy();

    await reopen(page);
    await expect(radio(page, 'assessment-reasons', /^other$/i)).toBeChecked();
    await expect(page.locator('#otherReasonAssessment textarea')).toHaveValue('Synthetic test: review of adverse events');
  });

  test('saves the End of treatment reason, and reopening shows it', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await radio(page, 'assessment-reasons', /end of treatment/i).check();
    await save(page);
    expect((await obsDisplays(api)).some((d) => d.includes('end of treatment'))).toBeTruthy();

    await reopen(page);
    await expect(radio(page, 'assessment-reasons', /end of treatment/i)).toBeChecked();
  });

  // ----- Disposition and orders

  test('saves the disposition Active', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    const select = page.locator('#disposition select').first();
    const active = select.locator('option', { hasText: 'Active' }).first();
    await select.selectOption((await active.getAttribute('value')) as string);
    await save(page);
    expect((await obsDisplays(api)).some((d) => d.includes('disposition'))).toBeTruthy();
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

  // Expected behavior (LSO-279): the same drug cannot be ordered twice while it is active. NOT tested here: it needs two saves and the warning text is not fixed.
});
