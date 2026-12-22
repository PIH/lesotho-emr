import { type Page } from '@playwright/test';
import { test, expect, birthdateYearsAgo, type SectionEncounter } from '../../core';
import { TB_FOLLOWUP_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { getEncounterObs, getPatientEncounters } from '../../commands';
import { SectionFormPage, VISIT_PAGE_URL, programEnrollments } from '../../pages';

// section-tb-status.xml: the Status section ("TB Follow-up Chart") of the MDR-TB Follow Up form (LSO-279, encounter type 131e3b40...). It holds
// the chief complaint, the reason for visit and the vital signs (vital-signs-widget.xml), and it enrolls the patient in the MDR-TB program
// when saved (<enrollInProgram>). It has no History section and no assessment date, facility or month of treatment (F-06, accepted as is).
//
// DRAFT: written from the form XML and the LSO-279 test plan; selectors are first guesses (the vitals ones are copied from section-tb-history).
// Run it and fix what fails, then remove this note.
//
// Known behavior from the LSO-279 testing (22 Dec 2026):
//   Expected behavior (tested as it works today): blood pressure does not compare systolic with diastolic (F-13 in LSO-243); a second follow-up form
//   in the same visit is not offered, which is intentional.
//   Not tested here, on purpose: blood glucose range (F-07, accepted as is).

const FORM = 'section-tb-status.xml';
const SUBMIT = '#submit';

test.describe('section-tb-status', () => {
  let section: SectionEncounter;

  const open = async (page: Page, createSectionEncounter: (o: any) => Promise<SectionEncounter>, patient: Record<string, string> = {}) => {
    section = await createSectionEncounter({
      encounterTypeUuid: TB_FOLLOWUP_ENCOUNTER_TYPE_UUID,
      patient: { givenName: 'AutoTBStatus', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02', ...patient },
    });
    await SectionFormPage.openEdit(page, FORM, section);
  };
  const save = async (page: Page) => {
    await page.locator(SUBMIT).click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);
  };
  const obsDisplays = async (api: any) => (await getEncounterObs(api, section.encounter.uuid)).map((o) => o.display.toLowerCase());

  test('EDIT shows the heading, the three sections and the Next/Save/Cancel buttons', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await expect(page.locator('h1').filter({ hasText: 'TB Follow-up Chart' })).toBeVisible();
    for (const id of ['chiefComplaint', 'visitReason', 'vital-signs']) {
      await expect(page.locator(`#${id}`), id).toBeVisible();
    }
    await expect(page.locator('#next')).toBeVisible();
    await expect(page.locator(SUBMIT)).toBeVisible();
    await expect(page.locator('#cancel')).toBeVisible();
  });

  test('saves the chief complaint and reason for visit with line breaks and special characters, and reopening shows them', async ({
    page,
    createSectionEncounter,
    api,
  }) => {
    await open(page, createSectionEncounter);
    const complaint = 'Synthetic test: cough & night sweats\nsecond line, "quoted" <b>not bold</b> 100%';
    const reason = 'Synthetic test: monthly review, féver';
    await page.locator('#chief-complaint textarea').fill(complaint);
    await page.locator('#visit-reason textarea').fill(reason);
    await save(page);
    // REST escapes HTML in the obs display (& becomes &amp;), so match text without special characters; the reopen check below covers them.
    expect((await obsDisplays(api)).some((d) => d.includes('night sweats'))).toBeTruthy();

    await SectionFormPage.openEdit(page, FORM, section);
    await expect(page.locator('#chief-complaint textarea')).toHaveValue(complaint);
    await expect(page.locator('#visit-reason textarea')).toHaveValue(reason);
  });

  test('BMI is calculated from weight and height and updates when either changes', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await page.locator('#weight_kg input').fill('55');
    await page.locator('#height_cm input').fill('160');
    await page.locator('#height_cm input').blur();
    await expect(page.locator('#calculated-bmi')).toHaveText('21.5');
    await page.locator('#weight_kg input').fill('39.7');
    await page.locator('#weight_kg input').blur();
    await expect(page.locator('#calculated-bmi')).toHaveText('15.5');
  });

  test('out-of-range vital signs are rejected and block the save', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await page.locator('#heart_rate input').fill('500');
    await page.locator('#temperature_c input').fill('50');
    await page.locator('#o2_sat input').fill('150');
    await page.locator(SUBMIT).click();
    await expect(page).not.toHaveURL(VISIT_PAGE_URL);
    await expect(page.locator('#heart_rate .field-error')).toContainText('300');
    await expect(page.locator('#temperature_c .field-error')).toContainText('43');
    await expect(page.locator('#o2_sat .field-error')).toContainText('100');
    expect(await getEncounterObs(api, section.encounter.uuid)).toHaveLength(0);
  });

  // Expected behavior for now (LSO-243 F-13): the form does not compare systolic with diastolic, so 80 over 120 saves. Update if a check is added.
  test('systolic blood pressure below diastolic is accepted (expected behavior)', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await page.locator('#bp_systolic input').fill('80');
    await page.locator('#bp_diastolic input').fill('120');
    await save(page);
  });

  // Scenario 3 of the test plan: a 5 year old has no reliable BMI, so the MUAC path matters. The widget shows MUAC for a child under 13 or a female.
  test('MUAC in cm and mm stay in sync and save for a child', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter, { givenName: 'AutoTBChild', gender: 'F', birthdate: birthdateYearsAgo(5) });
    await page.locator('#muac_cm').fill('18.5');
    await page.locator('#muac_cm').blur();
    await expect(page.locator('#muac_mm input')).toHaveValue('185');
    await page.locator('#muac_mm input').fill('190');
    await page.locator('#muac_mm input').blur();
    await expect(page.locator('#muac_cm')).toHaveValue('19');
    await page.locator('#muac_mm input').fill('185');
    await save(page);
    expect((await obsDisplays(api)).some((d) => d.includes('185'))).toBeTruthy();

    await SectionFormPage.openEdit(page, FORM, section);
    await expect(page.locator('#muac_mm input')).toHaveValue('185');
    await expect(page.locator('#muac_cm')).toHaveValue('18.5');
  });

  test('saving enrolls the patient in the MDR-TB program once, and editing does not enroll again', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await page.locator('#weight_kg input').fill('55');
    await save(page);
    const first = (await programEnrollments(api, section.patient.uuid)).filter((e) => /mdr/i.test(e.program.name) && e.dateCompleted === null);
    expect(first).toHaveLength(1);

    await SectionFormPage.openEdit(page, FORM, section);
    await page.locator('#weight_kg input').fill('56');
    await save(page);
    const second = (await programEnrollments(api, section.patient.uuid)).filter((e) => /mdr/i.test(e.program.name) && e.dateCompleted === null);
    expect(second).toHaveLength(1);
    expect(second[0].uuid).toBe(first[0].uuid);
  });

  // Scenario 6 of the test plan: edit a saved follow-up. The weight and BMI change, the same encounter is updated and no second one appears.
  test('editing weight updates the same encounter and recalculates BMI', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await page.locator('#weight_kg input').fill('40');
    await page.locator('#height_cm input').fill('160');
    await save(page);

    await SectionFormPage.openEdit(page, FORM, section);
    await expect(page.locator('#weight_kg input')).toHaveValue('40');
    await expect(page.locator('#calculated-bmi')).toHaveText('15.6');
    await page.locator('#weight_kg input').fill('42');
    await page.locator('#weight_kg input').blur();
    await expect(page.locator('#calculated-bmi')).toHaveText('16.4');
    await save(page);

    const followups = (await getPatientEncounters(api, section.patient.uuid)).filter((e) => e.encounterType.uuid === TB_FOLLOWUP_ENCOUNTER_TYPE_UUID);
    expect(followups).toHaveLength(1);
    expect(followups[0].uuid).toBe(section.encounter.uuid);
    expect((await obsDisplays(api)).some((d) => d.includes('42'))).toBeTruthy();
  });
});
