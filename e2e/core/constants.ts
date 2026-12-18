// Metadata uuids for the Lesotho configuration. The location, identifier source and encounter type uuids come from lesotho-emr
// (locations.csv, generators.csv) and the htmlforms; the EMR ID identifier type uuid is not in the repo (it is a placeholder in
// identifierTypes.csv), so it is read from .env: see .env.example.

// formEncounterType of tbIntake.xml ("MDR-TB Baseline")
export const MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID = 'f48a79ff-d0ea-4ee2-8c4b-71b4a6e6ebe8';
// TB follow-up encounter type (used by section-tb-history.xml's followup branch)
export const TB_FOLLOWUP_ENCOUNTER_TYPE_UUID = '131e3b40-bdbb-4b6f-bcb6-ab899b8a0f48';
