import { type Page } from '@playwright/test';
import { test, expect, type SectionEncounter } from '../../core';
import { MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { getEncounterObs } from '../../commands';
import { SectionFormPage, VISIT_PAGE_URL, pickEncounterDiagnosis } from '../../pages';

// section-dx.xml (from pihemr, shared by several sites): the Diagnosis section of the MDR-TB Baseline form. Coded diagnoses
// (encounterDiagnosesByObs, search box #diagnosis-search) and free-text clinical impression comments. Next, Save and Cancel buttons.
// This form is not in lesotho-emr, and @pih/pihemr-e2e may already test it; this spec checks how it behaves for the MDR-TB Baseline.
//
// DRAFT: first-guess selectors. Run it and fix what fails.
//
// Expected behavior (LSO-243 testing): the form asks for a "presumed or confirmed diagnosis" with a "required" label but a diagnosis
// can be saved without blocking. Not tested here because it is likely to be changed.

const FORM = 'section-dx.xml';

test.describe('section-dx', () => {
  let section: SectionEncounter;

  const open = async (page: Page, createSectionEncounter: (o: any) => Promise<SectionEncounter>) => {
    section = await createSectionEncounter({
      encounterTypeUuid: MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID,
      patient: { givenName: 'AutoTBDx', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02' },
    });
    await SectionFormPage.openEdit(page, FORM, section);
  };
  // The clinical note box. #data-collection also holds the hidden textarea[name=encounterDiagnoses] that stores the picked diagnoses.
  const note = (page: Page) => page.locator('#data-collection textarea:not([name="encounterDiagnoses"])');
  const obsDisplays = async (api: any) => (await getEncounterObs(api, section.encounter.uuid)).map((o) => o.display.toLowerCase());

  test('EDIT shows the diagnosis search and the Next/Save/Cancel buttons', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await expect(page.locator('#diagnosis-search')).toBeVisible();
    await expect(page.locator('#next')).toBeVisible();
    await expect(page.locator('#submit')).toBeVisible();
    await expect(page.locator('#cancel')).toBeVisible();
  });

  test('a diagnosis picked from the search is listed, and a primary diagnosis defaults to Confirmed', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await pickEncounterDiagnosis(page, 'tuberculosis');
    await expect(page.locator('.diagnosis')).toHaveCount(1);
    await expect(page.locator('.diagnosis').first()).toContainText(/confirmed/i);
  });

  test('saves a diagnosis and a clinical note, and reopening shows them', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await pickEncounterDiagnosis(page, 'tuberculosis');
    await note(page).fill('Synthetic test: cough, positive Xpert');
    await page.locator('#submit').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);

    const displays = await obsDisplays(api);
    expect(displays.some((d) => d.includes('synthetic test: cough, positive xpert'))).toBeTruthy();
    expect(displays.some((d) => d.includes('diagnos'))).toBeTruthy();

    await SectionFormPage.openEdit(page, FORM, section);
    await expect(page.locator('.diagnosis')).toHaveCount(1);
    await expect(note(page)).toHaveValue('Synthetic test: cough, positive Xpert');
  });
});
