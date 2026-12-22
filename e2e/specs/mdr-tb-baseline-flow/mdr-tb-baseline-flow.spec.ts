import { test, expect } from '../../core';
import { MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { getEncounterObs } from '../../commands';
import { SectionFormPage, VISIT_PAGE_URL, VisitPage, pickEncounterDiagnosis } from '../../pages';

// The whole MDR-TB Baseline form, the way a clinician at Botsabelo uses it: History, then Exam, then Diagnosis, then Plan. Each section is a
// separate form that edits the same encounter, so this test saves all four on one encounter and checks that the encounter holds the data
// of every section and that the visit page lists it. It saves only a little in each section: the section specs test the fields.
//
// DRAFT: first-guess selectors (the same ones as the section specs). Run it and fix what fails.

const SAVE_PLAN = '#buttons input.submitButton';

test('a clinician completes History, Exam, Diagnosis and Plan on one MDR-TB Baseline encounter', async ({ page, createSectionEncounter, api }) => {
  test.slow(); // four forms and the visit page
  const section = await createSectionEncounter({
    encounterTypeUuid: MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID,
    patient: { givenName: 'AutoTBFlow', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02' },
  });

  // History
  await SectionFormPage.openEdit(page, 'section-tb-history.xml', section);
  await page.locator('#chief-complaint textarea').fill('Synthetic test: cough for two weeks');
  await page.locator('#hiv-test-q').getByLabel('Negative', { exact: true }).check();
  await page.locator('#weight_kg input').fill('55');
  await page.locator('#height_cm input').fill('160');
  await page.locator('#submit').click();
  await expect(page).toHaveURL(VISIT_PAGE_URL);

  // Exam
  await SectionFormPage.openEdit(page, 'section-exam.xml', section);
  await page.locator('#general.toggle-div').click(); // each exam system is collapsed until its heading is clicked
  await page.locator('.exam-general-subform .abnormalObs input[type=checkbox]').first().check();
  await page.locator('#general-exam-comments textarea').fill('Synthetic test: thin');
  await page.locator('#submit').click();
  await expect(page).toHaveURL(VISIT_PAGE_URL);

  // Diagnosis
  await SectionFormPage.openEdit(page, 'section-dx.xml', section);
  await pickEncounterDiagnosis(page, 'tuberculosis');
  await page.locator('#submit').click();
  await expect(page).toHaveURL(VISIT_PAGE_URL);

  // Plan
  await page.goto(SectionFormPage.editUrl('section-tb-plan.xml', section));
  // the first textarea is the site of extrapulmonary TB, the second is the DR-TB treatment plan
  await page.locator('#tb-clinical-assessment textarea').nth(1).fill('Synthetic test: standard MDR regimen per protocol.');
  await page.locator(SAVE_PLAN).click();
  await expect(page).toHaveURL(VISIT_PAGE_URL);

  // One encounter holds the obs of all four sections
  const displays = (await getEncounterObs(api, section.encounter.uuid)).map((o) => o.display.toLowerCase());
  const has = (s: string) => displays.some((d) => d.includes(s));
  expect(has('cough for two weeks'), 'History').toBeTruthy();
  expect(has('synthetic test: thin'), 'Exam').toBeTruthy();
  expect(has('diagnos'), 'Diagnosis').toBeTruthy();
  expect(has('standard mdr regimen per protocol'), 'Plan').toBeTruthy();

  // Still one MDR-TB Baseline encounter, and the visit page lists it
  const res = await api.get(`encounter?patient=${section.patient.uuid}&encounterType=${MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID}&v=custom:(uuid)&limit=50`);
  expect((await res.json()).results).toHaveLength(1);
  const visit = await VisitPage.open(page, section.encounter.visitUuid);
  await expect(visit.encounterOfType(MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID)).toBeVisible();
});
