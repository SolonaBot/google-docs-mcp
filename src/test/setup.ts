import { promises as fs } from 'fs';
import * as path from 'path';

export interface TestConfig {
  service: string;
  tokenPath: string;
  oauthKeysPath: string;
  warningThreshold: number;
  criticalThreshold: number;
}

const TEST_FIXTURES_DIR = path.join(__dirname, '../../test/fixtures');

export async function setupTestEnvironment(): Promise<void> {
  try {
    await fs.rm(TEST_FIXTURES_DIR, { recursive: true, force: true });
  } catch (error) {
    // Ignore errors if directory doesn't exist
  }
  await fs.mkdir(TEST_FIXTURES_DIR, { recursive: true });
}

export async function cleanupTestEnvironment(): Promise<void> {
  try {
    await fs.rm(TEST_FIXTURES_DIR, { recursive: true, force: true });
  } catch (error) {
    // Ignore errors if directory doesn't exist
  }
}

export const TEST_CONFIG: TestConfig = {
  service: 'docs',
  tokenPath: path.join(TEST_FIXTURES_DIR, 'docs-tokens.json'),
  oauthKeysPath: path.join(TEST_FIXTURES_DIR, 'docs-oauth.keys.json'),
  warningThreshold: 3600000, // 1 hour
  criticalThreshold: 900000  // 15 minutes
};

export default {
  setupTestEnvironment,
  cleanupTestEnvironment,
  TEST_CONFIG,
  TEST_FIXTURES_DIR
};