import type { SiteSettings } from '@pih/pihemr-e2e/src/site';
// (`@pih/pihemr-e2e/src/site`, not the package root: the config imports this file, and only that entry loads no Playwright code.)
import { MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID } from './constants';

const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set (see .env.example)`);
  }
  return value;
};

// What makes the shared fixtures of pihemr (@pih/pihemr-e2e) Lesotho's. playwright.config.ts passes it as `use: { siteConfig: { getSite } }`.
export const getSite = (): SiteSettings => ({
  api: {
    baseUrl: requireEnv('E2E_BASE_URL'),
    username: requireEnv('E2E_USER_ADMIN_USERNAME'),
    password: requireEnv('E2E_USER_ADMIN_PASSWORD'),
  },
  patientIdentifier: {
    typeUuid: requireEnv('E2E_PATIENT_IDENTIFIER_TYPE_UUID'),
    sourceUuid: requireEnv('E2E_PATIENT_IDENTIFIER_SOURCE_UUID'),
  },
  visitLocationUuid: requireEnv('E2E_VISIT_LOCATION_UUID'),
  sessionLocationUuid: requireEnv('E2E_SESSION_LOCATION_UUID'),
  defaultProviderName: process.env.E2E_DEFAULT_PROVIDER_NAME,
});

export { MDR_TB_BASELINE_ENCOUNTER_TYPE_UUID };
