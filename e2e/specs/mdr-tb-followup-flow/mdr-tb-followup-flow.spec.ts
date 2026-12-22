import { createVisitWithEncounter } from '@pih/pihemr-e2e';
import { test, expect } from '../../core';
import { MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID, TB_FOLLOWUP_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { getEncounterObs, getPatientEncounters } from '../../commands';
import { SectionFormPage, VISIT_PAGE_URL, VisitPage, pickEncounterDiagnosis, programEnrollments } from '../../pages';

// The whole MDR-TB Follow Up form (LSO-279), the way a clinician at Botsabelo uses it at a return visit: Status, then Exam, then Diagnosis, then Plan.
// Each section is a separate form that edits the same encounter, so this test saves all four on one follow-up encounter and checks that the encounter
// holds the data of every section, that the patient is enrolled once, and that the visit page lists it. It saves only a little in each section: the
// section specs test the fields.
//
// The second test is scenario 7 of the test plan: a follow-up in a new visit for the same patient. It opens blank, saves its own values and leaves the
// first visit's values unchanged. (A second follow-up in the SAME visit is not offered by the visit page; that is intentional and is a button on the
// visit page, which this spec does not drive.)
//
// DRAFT: first-guess selectors (the same ones as the section specs). Run it and fix what fails, then remove this note.

const SAVE_PLAN = '#buttons input.submitButton';

test('a clinician completes Status, Exam, Diagnosis and Plan on one MDR-TB Follow Up encounter', async ({ page, createSectionEncounter, api }) => {
  test.slow(); // four forms and the visit page
  const section = await createSectionEncounter({
    encounterTypeUuid: TB_FOLLOWUP_ENCOUNTER_TYPE_UUID,
    patient: { givenName: 'AutoTBFollowFlow', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02' },
  });

  // Status
  await SectionFormPage.openEdit(page, 'section-tb-status.xml', section);
  await page.locator('#chief-complaint textarea').fill('Synthetic test: cough is better');
  await page.locator('#visit-reason textarea').fill('Synthetic test: monthly review');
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

  // Plan (on the follow-up form the first textarea of #tb-clinical-assessment is the DR-TB treatment plan)
  await page.goto(SectionFormPage.editUrl('section-tb-plan.xml', section));
  await page.locator('#tb-clinical-assessment textarea').first().fill('Synthetic test: continue the MDR regimen.');
  await page.locator('#assessment-reasons input[type=radio]').first().check();
  await page.locator(SAVE_PLAN).click();
  await expect(page).toHaveURL(VISIT_PAGE_URL);

  // One encounter holds the obs of all four sections
  const displays = (await getEncounterObs(api, section.encounter.uuid)).map((o) => o.display.toLowerCase());
  const has = (s: string) => displays.some((d) => d.includes(s));
  expect(has('cough is better'), 'Status').toBeTruthy();
  expect(has('synthetic test: thin'), 'Exam').toBeTruthy();
  expect(has('diagnos'), 'Diagnosis').toBeTruthy();
  expect(has('continue the mdr regimen'), 'Plan').toBeTruthy();

  // Still one follow-up encounter, one MDR-TB enrollment, and the visit page lists the encounter
  const followups = (await getPatientEncounters(api, section.patient.uuid)).filter((e) => e.encounterType.uuid === TB_FOLLOWUP_ENCOUNTER_TYPE_UUID);
  expect(followups).toHaveLength(1);
  const enrollments = (await programEnrollments(api, section.patient.uuid)).filter((e) => /mdr/i.test(e.program.name) && e.dateCompleted === null);
  expect(enrollments).toHaveLength(1);
  const visit = await VisitPage.open(page, section.encounter.visitUuid);
  await expect(visit.encounterOfType(TB_FOLLOWUP_ENCOUNTER_TYPE_UUID)).toBeVisible();
});

test('a follow-up in a new visit opens blank, saves its own values and leaves the earlier visit unchanged', async ({ page, createSectionEncounter, api, site }) => {
  test.slow();
  const first = await createSectionEncounter({
    encounterTypeUuid: TB_FOLLOWUP_ENCOUNTER_TYPE_UUID,
    patient: { givenName: 'AutoTBFollowRepeat', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02' },
  });
  await SectionFormPage.openEdit(page, 'section-tb-status.xml', first);
  await page.locator('#weight_kg input').fill('42');
  await page.locator('#height_cm input').fill('160');
  await page.locator('#submit').click();
  await expect(page).toHaveURL(VISIT_PAGE_URL);

  // End the first visit (a patient has one active visit at a time), then start a new visit with a new follow-up encounter.
  const stop = await api.post(`visit/${first.encounter.visitUuid}`, { data: { stopDatetime: new Date().toISOString() } });
  expect(stop.ok(), `end the first visit: ${stop.status()}`).toBeTruthy();
  const second = await createVisitWithEncounter(api, site, first.patient.uuid, TB_FOLLOWUP_ENCOUNTER_TYPE_UUID);
  expect(second.visitUuid).not.toBe(first.encounter.visitUuid);
  const secondSection = { patient: first.patient, encounter: second };

  // Status and Plan open blank: nothing is carried over from the first visit
  await SectionFormPage.openEdit(page, 'section-tb-status.xml', secondSection);
  await expect(page.locator('#weight_kg input')).toHaveValue('');
  await page.locator('#weight_kg input').fill('44');
  await page.locator('#height_cm input').fill('160');
  await page.locator('#submit').click();
  await expect(page).toHaveURL(VISIT_PAGE_URL);
  await page.goto(SectionFormPage.editUrl('section-tb-plan.xml', secondSection));
  await expect(page.locator('#tb-clinical-assessment textarea').first()).toHaveValue('');
  await page.locator('#assessment-reasons input[type=radio]').nth(4).check(); // the last reason on the list
  await page.locator(SAVE_PLAN).click();
  await expect(page).toHaveURL(VISIT_PAGE_URL);

  // Two follow-up encounters now, each with its own values
  const followups = (await getPatientEncounters(api, first.patient.uuid)).filter((e) => e.encounterType.uuid === TB_FOLLOWUP_ENCOUNTER_TYPE_UUID);
  expect(followups).toHaveLength(2);
  const firstObs = (await getEncounterObs(api, first.encounter.uuid)).map((o) => o.display.toLowerCase());
  const secondObs = (await getEncounterObs(api, second.uuid)).map((o) => o.display.toLowerCase());
  expect(firstObs.some((d) => d.includes('42')), 'the first visit keeps 42 kg').toBeTruthy();
  expect(firstObs.some((d) => d.includes('44')), 'the first visit has no 44 kg').toBeFalsy();
  expect(secondObs.some((d) => d.includes('44'))).toBeTruthy();

  // Still one MDR-TB enrollment across both visits
  const enrollments = (await programEnrollments(api, first.patient.uuid)).filter((e) => /mdr/i.test(e.program.name) && e.dateCompleted === null);
  expect(enrollments).toHaveLength(1);
  // The baseline encounter type is not involved
  expect((await getPatientEncounters(api, first.patient.uuid)).some((e) => e.encounterType.uuid === MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID)).toBeFalsy();
});
