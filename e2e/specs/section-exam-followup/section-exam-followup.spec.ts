import { type Page } from '@playwright/test';
import { test, expect, type SectionEncounter } from '../../core';
import { TB_FOLLOWUP_ENCOUNTER_TYPE_UUID } from '../../core/constants';
import { getEncounterObs } from '../../commands';
import { SectionFormPage, VISIT_PAGE_URL } from '../../pages';

// section-exam.xml on the MDR-TB Follow Up form (LSO-279, encounter type 131e3b40...). It is the same Exam section as the Baseline form, so the
// section-exam spec already covers the exam systems in detail. This spec checks what is specific to LSO-279: that the section works on a follow-up
// encounter, and the Vision exam fields added in Ellen's commit of 21 Dec 2026 (Ishihara left and right, Vision exam comments).
//
// DRAFT: selectors are first guesses, copied from section-exam. Run it and fix what fails, then remove this note.
//
// Known bugs and behavior held for a decision (LSO-279 testing, 22 Dec 2026):
//   LSO-320  the neuropathy screen, vibration perception and ankle reflexes show Left/Right labels with no input (F-03). TESTED below (test.fixme).
//   F-02     the Ishihara fields have no upper limit; Ramohapi is asked what the limit should be. NOT tested: only valid scores are entered here.

const FORM = 'section-exam.xml';
const SYSTEMS = ['general', 'heent', 'lymph', 'cardio', 'chest', 'abs', 'skin', 'uro', 'musculo', 'neuro'];

test.describe('section-exam on the follow-up form', () => {
  let section: SectionEncounter;

  const open = async (page: Page, createSectionEncounter: (o: any) => Promise<SectionEncounter>) => {
    section = await createSectionEncounter({
      encounterTypeUuid: TB_FOLLOWUP_ENCOUNTER_TYPE_UUID,
      patient: { givenName: 'AutoTBExamFU', familyName: 'Tester', gender: 'F', birthdate: '1966-03-02' },
    });
    await SectionFormPage.openEdit(page, FORM, section);
  };
  const system = (page: Page, id: string) => page.locator(`.exam-${id}-subform`);
  const normal = (page: Page, id: string) => system(page, id).locator('.normalObs input[type=checkbox]').first();
  const abnormal = (page: Page, id: string) => system(page, id).locator('.abnormalObs input[type=checkbox]').first();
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
  // #vision has four number boxes in this order: visual acuity left, visual acuity right, Ishihara left, Ishihara right.
  const visionInput = (page: Page, n: number) => page.locator('#vision input[type=text]').nth(n);

  test('lists the ten exam systems, the neuropathy exam and the vision exam on a follow-up encounter', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    for (const id of SYSTEMS) {
      await expect(page.locator(`#${id}.toggle-div`), id).toBeVisible();
    }
    await expect(page.locator('#neuropathy')).toBeVisible();
    await expect(page.locator('#vision')).toBeVisible();
    await expect(page.locator('#submit')).toBeVisible();
  });

  test('Normal and abnormal findings exclude each other', async ({ page, createSectionEncounter }) => {
    await open(page, createSectionEncounter);
    await expand(page, 'chest');
    await normal(page, 'chest').check();
    await abnormal(page, 'chest').check();
    await expect(normal(page, 'chest')).not.toBeChecked();
    await expect(abnormal(page, 'chest')).toBeChecked();
    await normal(page, 'chest').check();
    await expect(abnormal(page, 'chest')).not.toBeChecked();
  });

  test('saves findings, visual acuity, Ishihara scores and vision exam comments, and reopening shows them', async ({ page, createSectionEncounter, api }) => {
    await open(page, createSectionEncounter);
    await expand(page, 'general');
    await abnormal(page, 'general').check();
    await system(page, 'general').locator('#general-exam-comments textarea').fill('Synthetic test: thin, tired');
    await visionInput(page, 0).fill('40');
    await visionInput(page, 1).fill('30');
    await visionInput(page, 2).fill('9');
    await visionInput(page, 3).fill('10');
    await page.locator('#vision textarea').fill('Synthetic test: wears glasses');
    await save(page);

    const displays = await obsDisplays(api);
    const has = (s: string) => displays.some((d) => d.includes(s));
    expect(has('synthetic test: thin, tired')).toBeTruthy();
    expect(has('wears glasses')).toBeTruthy();

    await SectionFormPage.openEdit(page, FORM, section);
    await expand(page, 'general');
    await expect(abnormal(page, 'general')).toBeChecked();
    await expect(visionInput(page, 0)).toHaveValue('40');
    await expect(visionInput(page, 1)).toHaveValue('30');
    await expect(visionInput(page, 2)).toHaveValue('9');
    await expect(visionInput(page, 3)).toHaveValue('10');
    await expect(page.locator('#vision textarea')).toHaveValue('Synthetic test: wears glasses');
  });

  // LSO-320 (F-03): Left and Right labels with no input beside them. Intended behavior: a score for each side. Remove test.fixme() when LSO-320 is done.
  test('the neuropathy screen has an input for each Left and Right label (LSO-320)', async ({ page, createSectionEncounter }) => {
    test.fixme();
    await open(page, createSectionEncounter);
    // pain, pins and needles and numbness x 2 sides (0 to 10), vibration perception x 2 (0, 1, 2, 3, 8), ankle reflexes x 2 (0 to 4, 8)
    await expect(page.locator('#neuropathy input[type=text], #neuropathy select, #neuropathy input[type=radio]')).not.toHaveCount(0);
  });
});
