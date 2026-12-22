
## Specs added on 17 Dec 2026 (draft, selectors are first guesses)
- `section-exam`: systems, Normal/abnormal exclusion, save and reopen. `test.fixme()` for LSO-320 (neuropathy Left/Right inputs).
- `section-dx`: diagnosis search, save and reopen (the form comes from pihemr; the shared package may already cover it).
- `section-tb-plan`: labels fixed in LSO-243, confirmation dates, save and reopen, medication order. tests for the profile of drug resistance (LSO-325) and the extrapulmonary site text box (LSO-323), both now on the form. LSO-324 (X-ray order Expired) is not covered.
- `mdr-tb-baseline-flow`: History, Exam, Diagnosis and Plan saved on one encounter.

## Follow Up specs added on 22 Dec 2026 (LSO-327, form from LSO-279)
Run on kol-ci on 22 Dec 2026: 25 passed, 1 skipped (the LSO-320 `test.fixme()`). The DRAFT notes at the top of these specs can be removed now that they pass.
- `section-tb-status`: chief complaint and reason for visit, vital signs (BMI, out-of-range values, MUAC cm/mm), MDR-TB program enrollment once only. Systolic below diastolic is accepted (F-13, tested as expected behavior).
- `section-exam-followup`: the Exam section on a follow-up encounter, plus the vision exam (visual acuity, Ishihara, comments). `test.fixme()` for LSO-320. The Ishihara upper limit (F-02) is not tested.
- `section-tb-plan-followup`: which parts show on Follow Up and which only on Baseline, treatment end date, nutrition and health behavior, reason for next assessment, end of treatment reason, disposition, medication order. F-01, F-04, F-05, F-09 and F-11 are held for a decision and not tested; the nutrition tick boxes in conflicting combinations (F-08) are tested as expected behavior.
- `mdr-tb-followup-flow`: Status, Exam, Diagnosis and Plan saved on one follow-up encounter, and a follow-up in a new visit leaving the earlier visit unchanged.
- REST escapes HTML in an obs `display` (`&` comes back as `&amp;`). Check special characters by reopening the form, not by matching `display`.
