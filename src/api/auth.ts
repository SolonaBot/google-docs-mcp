#!/usr/bin/env node
import { authenticate } from '@google-cloud/local-auth';
import { OAuth2Client } from 'google-auth-library';
import { google } from 'googleapis';
import * as fs from 'fs/promises';
import * as path from 'path';

// API scopes required for Google Docs operations
const SCOPES = [
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/drive.file'
];

// Environment-based configuration
const TOKEN_DIR = process.env.TOKEN_DIR || path.join(process.env.HOME || process.env.USERPROFILE || '/tmp', '.config', 'google-docs-mcp');
const TOKEN_PATH = process.env.TOKEN_PATH || path.join(TOKEN_DIR, '.gcp-saved-tokens.json');
const CREDENTIALS_PATH = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(process.cwd(), 'gcp-oauth.keys.json');

// Create token directory on module load
(async () => {
  try {
    await fs.mkdir(TOKEN_DIR, { recursive: true, mode: 0o700 });
  } catch (err) {
    console.error('Error creating token directory:', err);
  }
})();

export class GoogleAuth {
  private static instance: GoogleAuth;
  private client: OAuth2Client | null = null;
  private tokenRefreshTimeout?: NodeJS.Timeout;

  private constructor() {}

  public static getInstance(): GoogleAuth {
    if (!GoogleAuth.instance) {
      GoogleAuth.instance = new GoogleAuth();
    }
    return GoogleAuth.instance;
  }

  /**
   * Reads previously authorized credentials from the save file.
   */
  private async loadSavedCredentialsIfExist(): Promise<OAuth2Client | null> {
    try {
      console.error('Loading credentials from:', TOKEN_PATH);
      const content = await fs.readFile(TOKEN_PATH);
      const credentials = JSON.parse(content.toString());
      return google.auth.fromJSON(credentials) as OAuth2Client;
    } catch (err) {
      console.error('Error loading credentials:', err);
      return null;
    }
  }

  /**
   * Serializes credentials to a file compatible with GoogleAuth.fromJSON.
   */
  private async saveCredentials(client: OAuth2Client): Promise<void> {
    try {
      const content = await fs.readFile(CREDENTIALS_PATH);
      const keys = JSON.parse(content.toString());
      const key = keys.installed || keys.web;
      const payload = {
        type: 'authorized_user',
        client_id: key.client_id,
        client_secret: key.client_secret,
        refresh_token: client.credentials.refresh_token,
      };

      await fs.mkdir(TOKEN_DIR, { recursive: true, mode: 0o700 });
      await fs.writeFile(TOKEN_PATH, JSON.stringify(payload));
      await fs.chmod(TOKEN_PATH, 0o600);
      console.error('Credentials saved successfully');
    } catch (err) {
      console.error('Error saving credentials:', err);
      throw err;
    }
  }

  /**
   * Sets up automatic token refresh before expiry
   */
  private setupTokenRefresh(client: OAuth2Client): void {
    if (this.tokenRefreshTimeout) {
      clearTimeout(this.tokenRefreshTimeout);
    }

    const credentials = client.credentials;
    const expiryDate = credentials.expiry_date;
    
    if (expiryDate) {
      const now = Date.now();
      const refreshTime = expiryDate - now - 5 * 60 * 1000; // 5 minutes before expiry
      
      if (refreshTime > 0) {
        this.tokenRefreshTimeout = setTimeout(async () => {
          try {
            const response = await client.refreshAccessToken();
            client.setCredentials(response.credentials);
            await this.saveCredentials(client);
            this.setupTokenRefresh(client); // Setup next refresh
          } catch (error) {
            console.error('Error refreshing token:', error);
          }
        }, refreshTime);
      }
    }
  }

  /**
   * Load or request authorization to call APIs.
   */
  public async authorize(): Promise<OAuth2Client> {
    let client = await this.loadSavedCredentialsIfExist();
    if (client) {
      this.setupTokenRefresh(client);
      this.client = client;
      return client;
    }

    client = await authenticate({
      scopes: SCOPES,
      keyfilePath: CREDENTIALS_PATH,
    });

    if (client.credentials) {
      await this.saveCredentials(client);
      this.setupTokenRefresh(client);
    }

    this.client = client;
    return client;
  }

  /**
   * Get the authorized OAuth2 client.
   * If not already authorized, will perform authorization.
   */
  public async getClient(): Promise<OAuth2Client> {
    if (!this.client) {
      await this.authorize();
    }
    if (!this.client) {
      throw new Error('Failed to initialize OAuth2 client');
    }
    return this.client;
  }

  /**
   * Create a new Docs API instance with the authorized client
   */
  public async createDocsClient() {
    const auth = await this.getClient();
    return google.docs({ version: 'v1', auth });
  }

  /**
   * Cleanup resources
   */
  public dispose(): void {
    if (this.tokenRefreshTimeout) {
      clearTimeout(this.tokenRefreshTimeout);
    }
  }
}

// Export a default instance
export default GoogleAuth.getInstance();