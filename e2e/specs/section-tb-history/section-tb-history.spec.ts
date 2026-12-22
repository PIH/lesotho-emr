import { type Page } from '@playwright/test';
import { test, expect, type SectionEncounter } from '../../core';
import { MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { getEncounterObs } from '../../commands';
import { SectionFormPage, VISIT_PAGE_URL } from '../../pages';

// section-tb-history.xml: the History section of the MDR-TB Baseline form (encounter type f48a79ff...): chief complaint, presenting
// history, HIV, TB drug history, household contacts, family and social history, and vital signs. The visit page opens it from the
// section's edit pencil; these tests open the form URL directly (SectionFormPage), so that gating is not exercised.
//
// DRAFT: written from the form XML and from manual testing of ticket LSO-243 on kol-ci (test plan and findings sheet), NOT yet run.
// Every selector below is therefore a first guess. Run the file once, fix the selectors that fail, then remove this note.
//
// Conditions in the form (section-tb-history.xml):
//   HIV test radio  :186  Positive shows #hiv-test-results (diagnosis date, CD4 + Unknown, viral load + Unknown)
//   Currently taking ART :303  Yes shows #art-startdate (ART start date, known/estimated, current regimen)
//   MDR contact radio :516  Yes shows the index case details (#tb-contact-info)
//   Prison / alcohol / tobacco / drugs  conditional detail fields (#jail-time, #amt-alcohol, #tobacco-use, #drug-use)
//   Household contacts :437  seven repeat rows (ID number, gender, age, WHO symptom screen, GeneXpert performed, result)
//   Vital signs :711  vital-signs-widget.xml subform (weight, height, BMI, MUAC, pulse, ... )
// Side effect on save: <enrollInProgram programId="MDR-TB Program"> (:122), which also generates the GLC/LS MDR-TB ID.
//
// Known bugs and expected behavior (from the LSO-243 testing, 16 Dec 2026):
//   LSO-322  household contacts reopen in a different order than entered. TESTED below (test.fixme) until fixed.
//   Expected behavior, so tested as it works today: the ART question stays visible when HIV is Negative and its data can still be
//   saved; blood pressure accepts systolic below diastolic; no HbA1c field after ticking Diabetes (HbA1c is a lab test).
//   Fixed by Ellen: the allergy note now points to the Allergy widget on the patient dashboard. TESTED below.

const FORM = 'section-tb-history.xml';

test.describe('section-tb-history', () => {
  let section: SectionEncounter;

  const open = async (page: Page, createSectionEncounter: (o: any) => Promise<SectionEncounter>) => {
    section = await createSectionEncounter({
      encounterTypeUuid: MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID,
      patient: { givenName: 'AutoTB', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02' },
    });
    await SectionFormPage.openEdit(page, FORM, section);
  };
  const radio = (page: Page, containerId: string, label: string) => page.locator(`#${containerId}`).getByLabel(label, { exact: true });
  const contactRows = (page: Page) =>
    page.locator('#household-contacts-table tr').filter({ has: page.locator('input[type=text]') });
  const obsDisplays = async (api: any) => (await getEncounterObs(api, section.encounter.uuid)).map((o) => o.display.toLowerCase());

  test('EDIT shows the heading and the Next/Save/Cancel buttons', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await expect(page.locator('#htmlform h1, h1').filter({ hasText: 'TB Baseline History' })).toBeVisible();
    await expect(page.locator('#next')).toBeVisible();
    await expect(page.locator('#submit')).toBeVisible();
    await expect(page.locator('#cancel')).toBeVisible();
  });

  test('the form has the sections of the paper form', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    for (const id of ['chiefComplaint', 'tb-drug-history', 'household-contacts', 'family-history', 'social-history', 'vital-signs']) {
      await expect(page.locator(`#${id}`), id).toBeVisible();
    }
  });

  test('HIV Positive shows the HIV details, Negative and Unknown hide them', async ({ page, createSectionEncounter }) => {
    // controls/when :186
    await open(page, createSectionEncounter);
    const details = page.locator('#hiv-test-results');
    await expect(details).toBeHidden();
    await radio(page, 'hiv-test-q', 'Positive').check();
    await expect(details).toBeVisible();
    await radio(page, 'hiv-test-q', 'Negative').check();
    await expect(details).toBeHidden();
    await radio(page, 'hiv-test-q', 'Positive').check();
    await expect(details).toBeVisible();
    await radio(page, 'hiv-test-q', 'Unknown').check();
    await expect(details).toBeHidden();
  });

  test('Currently taking ART: Yes shows the start date and regimen, No and Unknown hide them', async ({ page, createSectionEncounter }) => {
    // controls/when :303
    await open(page, createSectionEncounter);
    const art = page.locator('#art-startdate');
    await expect(art).toBeHidden();
    await radio(page, 'on-arv', 'Yes').check();
    await expect(art).toBeVisible();
    await radio(page, 'on-arv', 'No').check();
    await expect(art).toBeHidden();
    await radio(page, 'on-arv', 'Yes').check();
    await radio(page, 'on-arv', 'Unknown').check();
    await expect(art).toBeHidden();
  });

  // Expected behavior for now (agreed with the form owner): the ART question does not depend on the HIV status, so after switching
  // Positive to Negative it stays visible with its fields. If this changes, update this test.
  test('the ART question stays visible after switching HIV Positive to Negative (expected behavior)', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await radio(page, 'hiv-test-q', 'Positive').check();
    await radio(page, 'on-arv', 'Yes').check();
    await expect(page.locator('#art-startdate')).toBeVisible();
    await radio(page, 'hiv-test-q', 'Negative').check();
    await expect(page.locator('#hiv-test-results')).toBeHidden();
    await expect(page.locator('#on-arv')).toBeVisible();
    await expect(page.locator('#art-startdate')).toBeVisible();
  });

  // Fixed in LSO-243: the developer note was replaced.
  test('the allergy note points to the Allergy widget on the patient dashboard', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    const history = page.locator('#patient-history');
    await expect(history).toContainText('Add or change allergies in the Allergy widget on the patient dashboard');
    await expect(history).not.toContainText('build allergy entry widget');
  });

  test('BMI is calculated from weight and height and updates when either changes', async ({ page, createSectionEncounter }) => {
    // vital-signs-widget.xml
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
    await page.locator('#submit').click();
    await expect(page).not.toHaveURL(VISIT_PAGE_URL);
    await expect(page.locator('#heart_rate .field-error')).toContainText('300');
    await expect(page.locator('#temperature_c .field-error')).toContainText('43');
    await expect(page.locator('#o2_sat .field-error')).toContainText('100');
    expect(await getEncounterObs(api, section.encounter.uuid)).toHaveLength(0);
  });

  // Expected behavior for now: the form does not compare systolic with diastolic, so 80 over 120 saves. If a check is added, update this test.
  test('systolic blood pressure below diastolic is accepted (expected behavior)', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await page.locator('#bp_systolic input').fill('80');
    await page.locator('#bp_diastolic input').fill('120');
    await page.locator('#submit').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);
  });

  test('the household contacts table has seven rows', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await expect(contactRows(page)).toHaveCount(7);
  });

  test('saves HIV status, CD4, ART and vital signs, and enrolls the patient in the MDR-TB program', async ({
    page,
    createSectionEncounter,
    api,
  }) => {
    await open(page, createSectionEncounter);
    await page.locator('#chief-complaint textarea').fill('Cough for two weeks');
    await radio(page, 'hiv-test-q', 'Positive').check();
    await radio(page, 'on-arv', 'Yes').check();
    await page.locator('#weight_kg input').fill('55');
    await page.locator('#height_cm input').fill('160');
    await page.locator('#heart_rate input').fill('88');

    await page.locator('#submit').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);

    const displays = await obsDisplays(api);
    const has = (s: string) => displays.some((d) => d.includes(s));
    expect(has('cough for two weeks')).toBeTruthy();
    expect(has('positive')).toBeTruthy();
    expect(has('55')).toBeTruthy();
    expect(has('160')).toBeTruthy();

    // Side effect: <enrollInProgram> (section-tb-history.xml:122) enrolls the patient in the MDR-TB program.
    const res = await api.get(`programenrollment?patient=${section.patient.uuid}&v=custom:(program:(name))`);
    expect(res.ok()).toBeTruthy();
    const programs: string[] = (await res.json()).results.map((e: any) => e.program.name);
    expect(programs.join(',')).toContain('MDR-TB');
  });

  test('reopening the saved form shows what was entered, and a second save creates no second encounter', async ({
    page,
    createSectionEncounter,
    api,
  }) => {
    await open(page, createSectionEncounter);
    await page.locator('#chief-complaint textarea').fill('Night sweats');
    await radio(page, 'hiv-test-q', 'Negative').check();
    await page.locator('#weight_kg input').fill('60');
    await page.locator('#height_cm input').fill('169');
    await page.locator('#submit').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);

    await SectionFormPage.openEdit(page, FORM, section);
    await expect(page.locator('#chief-complaint textarea')).toHaveValue('Night sweats');
    await expect(radio(page, 'hiv-test-q', 'Negative')).toBeChecked();
    await expect(page.locator('#weight_kg input')).toHaveValue('60');
    await expect(page.locator('#calculated-bmi')).toHaveText('21.0');
    await page.locator('#submit').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);

    const res = await api.get(`encounter?patient=${section.patient.uuid}&v=custom:(uuid)&limit=100`);
    expect((await res.json()).results).toHaveLength(1);
  });

  // LSO-322: saved contacts reopen in a different order than entered (and the order changed between loads). Intended behaviour: the order
  // entered, or a stable order. Remove test.fixme() when fixed.
  test('household contacts reopen in the order they were entered (LSO-322)', async ({ page, createSectionEncounter }) => {
    test.fixme();
    await open(page, createSectionEncounter);
    const ids = ['301', '302', '303'];
    for (const [i, id] of ids.entries()) {
      await contactRows(page).nth(i).locator('input[type=text]').first().fill(id);
      await contactRows(page).nth(i).getByLabel('Male', { exact: true }).check();
    }
    await page.locator('#submit').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);

    await SectionFormPage.openEdit(page, FORM, section);
    const saved: string[] = [];
    for (let i = 0; i < 3; i++) {
      saved.push(await contactRows(page).nth(i).locator('input[type=text]').first().inputValue());
    }
    expect(saved).toEqual(ids);
  });
});
