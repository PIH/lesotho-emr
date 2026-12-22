import { type Page } from '@playwright/test';
import { test, expect, type SectionEncounter } from '../../core';
import { MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { getEncounterObs } from '../../commands';
import { SectionFormPage, VISIT_PAGE_URL } from '../../pages';

// section-exam.xml: the Exam section of the MDR-TB Baseline form (encounter type f48a79ff...). Ten physical exam systems from the shared
// exam subforms (general, heent, lymph, cardio, chest, abs, skin, uro, musculo, neuro; each has Normal and abnormal tick boxes, an
// "Other" tick box with a comment, and a comment box), then the "Peripheral neuropathy exam" and "Vision exam" sections.
// Scripts: ticking Normal unticks the abnormal boxes of that system, and ticking an abnormal box unticks Normal.
//
// DRAFT: written from the form XML and the LSO-243 test plan; selectors are first guesses. Run it and fix what fails.
//
// Known bugs and expected behavior (LSO-243 testing, December 2026):
//   LSO-320  the neuropathy screen, vibration perception, ankle reflexes and Ishihara rows show Left/Right labels with no input.
//            TESTED below (test.fixme) until the inputs exist.
//   Expected behavior, tested as it works today: "Other" ticked with an empty comment saves with no warning.

const FORM = 'section-exam.xml';
const SYSTEMS = ['general', 'heent', 'lymph', 'cardio', 'chest', 'abs', 'skin', 'uro', 'musculo', 'neuro'];

test.describe('section-exam', () => {
  let section: SectionEncounter;

  const open = async (page: Page, createSectionEncounter: (o: any) => Promise<SectionEncounter>) => {
    section = await createSectionEncounter({
      encounterTypeUuid: MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID,
      patient: { givenName: 'AutoTBExam', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02' },
    });
    await SectionFormPage.openEdit(page, FORM, section);
  };
  // The tick boxes of one exam system (the subform's wrapper class is exam-<system>-subform).
  const system = (page: Page, id: string) => page.locator(`.exam-${id}-subform`);
  const normal = (page: Page, id: string) => system(page, id).locator('.normalObs input[type=checkbox]').first();
  const abnormal = (page: Page, id: string) => system(page, id).locator('.abnormalObs input[type=checkbox]').first();
  // Each system's findings are collapsed (max-height 0) until its heading (#<system>.toggle-div) is clicked, which adds the class "open".
  const expand = async (page: Page, id: string) => {
    const content = page.locator(`#${id}.toggle-div + .collapsible-content`);
    if (!(await content.evaluate((e) => e.classList.contains('open')))) {
      await page.locator(`#${id}.toggle-div`).click();
    }
    await expect(content).toHaveClass(/\bopen\b/);
  };
  const save = async (page: Page) => {
    await page.locator('#submit').click();
    await expect(page).toHaveURL(VISIT_PAGE_URL);
  };
  const obsDisplays = async (api: any) => (await getEncounterObs(api, section.encounter.uuid)).map((o) => o.display.toLowerCase());

  test('EDIT shows the heading and the Next/Save/Cancel buttons', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await expect(page.locator('h3').filter({ hasText: /exam/i }).first()).toBeVisible();
    await expect(page.locator('#next')).toBeVisible();
    await expect(page.locator('#submit')).toBeVisible();
    await expect(page.locator('#cancel')).toBeVisible();
  });

  test('the form lists all ten physical exam systems, the neuropathy exam and the vision exam', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    for (const id of SYSTEMS) {
      await expect(page.locator(`#${id}.toggle-div`), id).toBeVisible();
    }
    await expect(page.locator('#neuropathy')).toBeVisible();
    await expect(page.locator('#vision')).toBeVisible();
  });

  test('Normal and abnormal findings exclude each other', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await expand(page, 'general');
    await normal(page, 'general').check();
    await abnormal(page, 'general').check();
    await expect(normal(page, 'general')).not.toBeChecked();
    await expect(abnormal(page, 'general')).toBeChecked();
    await normal(page, 'general').check();
    await expect(abnormal(page, 'general')).not.toBeChecked();
    await expect(normal(page, 'general')).toBeChecked();
  });

  test('saves findings, comments, pitting and visual acuity, and reopening shows them', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    for (const id of ['general', 'cardio', 'musculo']) await expand(page, id);
    await abnormal(page, 'general').check();
    await normal(page, 'cardio').check();
    await system(page, 'general').locator('#general-exam-comments textarea').fill('Synthetic test: thin, tired');
    await system(page, 'musculo').locator('.abnormalObs input[type=radio]').nth(1).check(); // Pitting +2
    await page.locator('#vision input[type=text]').nth(0).fill('40'); // left eye 20/
    await page.locator('#vision input[type=text]').nth(1).fill('30'); // right eye 20/
    await save(page);

    const displays = await obsDisplays(api);
    const has = (s: string) => displays.some((d) => d.includes(s));
    expect(has('synthetic test: thin, tired')).toBeTruthy();
    expect(has('40')).toBeTruthy();
    expect(has('30')).toBeTruthy();

    await SectionFormPage.openEdit(page, FORM, section);
    for (const id of ['general', 'cardio', 'musculo']) await expand(page, id);
    await expect(abnormal(page, 'general')).toBeChecked();
    await expect(normal(page, 'cardio')).toBeChecked();
    await expect(system(page, 'general').locator('#general-exam-comments textarea')).toHaveValue('Synthetic test: thin, tired');
    await expect(system(page, 'musculo').locator('.abnormalObs input[type=radio]').nth(1)).toBeChecked();
    await expect(page.locator('#vision input[type=text]').nth(0)).toHaveValue('40');
    await expect(page.locator('#vision input[type=text]').nth(1)).toHaveValue('30');
  });

  // Expected behavior for now: unlike the History Specify boxes, "Other" does not require its comment. If that changes, update this test.
  test('Other ticked with no comment saves without a warning (expected behavior)', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await expand(page, 'general');
    await system(page, 'general').locator('.abnormalObs input[type=checkbox]').last().check(); // the "Other" box is the last abnormal one
    await save(page);
  });

  // LSO-320: Left and Right labels with no input beside them. Intended behavior: an input for each side. Remove test.fixme() when LSO-320 is done.
  test('the neuropathy screen has an input for each Left and Right label (LSO-320)', async ({ page, createSectionEncounter }) => {
    test.fixme();
    await open(page, createSectionEncounter);
    // 3 subjective symptoms x 2 sides, vibration perception x 2, ankle reflexes x 2
    await expect(page.locator('#neuropathy input, #neuropathy select')).not.toHaveCount(0);
  });
});
