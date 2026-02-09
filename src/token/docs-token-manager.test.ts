/// <reference types="@jest/globals" />

import { promises as fsPromises } from 'fs';
import testSetup from '../test/setup';
import { DocsTokenManager } from './docs-token-manager';

// Mock the logger
jest.mock('../utils/logger');

// Mock the OAuth2Client
jest.mock('google-auth-library', () => {
  class MockOAuth2Client {
    credentials: any;
    constructor() {
      this.credentials = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        expiry_date: Date.now() + 7200000, // 2 hours in future
        token_type: 'Bearer',
        scope: ['https://www.googleapis.com/auth/documents']
      };
    }

    setCredentials(creds: any) {
      this.credentials = { ...this.credentials, ...creds };
    }

    async refreshAccessToken() {
      return {
        credentials: {
          access_token: 'new-test-access-token',
          refresh_token: this.credentials.refresh_token,
          expiry_date: Date.now() + 7200000,
          token_type: 'Bearer',
          scope: 'https://www.googleapis.com/auth/documents'
        }
      };
    }
  }

  return { OAuth2Client: MockOAuth2Client };
});

describe('DocsTokenManager', () => {
  let manager: any;

  beforeEach(async () => {
    await testSetup.setupTestEnvironment();

    // Create test OAuth keys
    await fsPromises.writeFile(testSetup.TEST_CONFIG.oauthKeysPath, JSON.stringify({
      web: {
        client_id: 'test-client-id',
        project_id: 'test-project',
        auth_uri: 'https://accounts.google.com/o/oauth2/auth',
        token_uri: 'https://oauth2.googleapis.com/token',
        auth_provider_x509_cert_url: 'https://www.googleapis.com/oauth2/v1/certs',
        client_secret: 'test-client-secret',
        redirect_uris: ['http://localhost:3000/oauth2callback']
      }
    }));

    const initialTokens = {
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expiry_date: Date.now() + 7200000,
      token_type: 'Bearer',
      scope: ['https://www.googleapis.com/auth/documents']
    };

    await fsPromises.writeFile(testSetup.TEST_CONFIG.tokenPath, JSON.stringify(initialTokens));
    
    manager = new DocsTokenManager(testSetup.TEST_CONFIG);
  });

  afterEach(async () => {
    jest.clearAllMocks();
    await testSetup.cleanupTestEnvironment();
  });

  it('should validate token successfully', async () => {
    const result = await manager.validateToken();
    expect(result.isValid).toBe(true);
    expect(result.expiresIn).toBeGreaterThan(0);
  });

  it('should refresh token successfully', async () => {
    let refreshEventFired = false;
    manager.once('token.refresh', () => {
      refreshEventFired = true;
    });

    const result = await manager.refreshToken();
    expect(result.success).toBe(true);
    expect(result.newTokens).toBeDefined();
    if (result.success) {
      expect(result.newTokens?.access_token).toBe('new-test-access-token');
    }
    expect(refreshEventFired).toBe(true);
  });

  it('should emit warning for expiring token', async () => {
    // Set token to expire soon
    const expiringTokens = {
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expiry_date: Date.now() + testSetup.TEST_CONFIG.warningThreshold - 1000,
      token_type: 'Bearer',
      scope: ['https://www.googleapis.com/auth/documents']
    };

    await fsPromises.writeFile(testSetup.TEST_CONFIG.tokenPath, JSON.stringify(expiringTokens));

    let warningEventFired = false;
    manager.once('token.warning', (service: string, expiresIn: number) => {
      expect(service).toBe('docs');
      expect(expiresIn).toBeLessThan(testSetup.TEST_CONFIG.warningThreshold);
      warningEventFired = true;
    });

    await manager.validateToken();
    expect(warningEventFired).toBe(true);
  });

  it('should emit error for critical token expiry', async () => {
    // Set token to critically expire
    const criticalTokens = {
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expiry_date: Date.now() + testSetup.TEST_CONFIG.criticalThreshold - 1000,
      token_type: 'Bearer',
      scope: ['https://www.googleapis.com/auth/documents']
    };

    await fsPromises.writeFile(testSetup.TEST_CONFIG.tokenPath, JSON.stringify(criticalTokens));

    let criticalEventFired = false;
    manager.once('token.critical', (service: string, expiresIn: number) => {
      expect(service).toBe('docs');
      expect(expiresIn).toBeLessThan(testSetup.TEST_CONFIG.criticalThreshold);
      criticalEventFired = true;
    });

    await manager.validateToken();
    expect(criticalEventFired).toBe(true);
  });
});