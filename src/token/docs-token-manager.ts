import type {
  TokenManagerConfig,
  TokenInfo,
  TokenValidationResult,
  TokenRefreshResult,
  TokenHealthStatus,
  OAuth2Client
} from '../types/token-manager';

import { OAuth2Client as GoogleOAuth2Client } from 'google-auth-library';
import { promises as fs } from 'fs';
import { EventEmitter } from 'events';
import logger from '../utils/logger';

class DocsTokenManager extends EventEmitter {
  private oauth2Client: OAuth2Client | null = null;
  private config: TokenManagerConfig;
  private lastRefreshAttempt?: number;
  private lastRefreshSuccess?: number;
  private errorCount: number = 0;

  constructor(config: TokenManagerConfig) {
    super();
    this.config = config;
    this.initializeOAuthClient().catch(error => {
      logger.error('Failed to initialize OAuth2Client', { error });
    });
  }

  private async initializeOAuthClient(): Promise<void> {
    try {
      const keysContent = await fs.readFile(this.config.oauthKeysPath, 'utf8');
      const keys = JSON.parse(keysContent);
      
      const client = new GoogleOAuth2Client(
        keys.web.client_id,
        keys.web.client_secret,
        keys.web.redirect_uris[0]
      );

      const tokens = await this.loadTokens();
      if (tokens) {
        client.setCredentials({
          ...tokens,
          scope: Array.isArray(tokens.scope) ? tokens.scope.join(' ') : tokens.scope
        });
      }
      
      this.oauth2Client = client;
    } catch (error) {
      logger.error('Failed to initialize OAuth2Client', { error });
      throw error;
    }
  }

  private async loadTokens(): Promise<TokenInfo | null> {
    try {
      const content = await fs.readFile(this.config.tokenPath, 'utf8');
      return JSON.parse(content);
    } catch (error) {
      logger.error('Failed to load tokens', { error });
      return null;
    }
  }

  private async saveTokens(tokens: TokenInfo): Promise<void> {
    try {
      await fs.writeFile(
        this.config.tokenPath,
        JSON.stringify(tokens, null, 2)
      );
    } catch (error) {
      logger.error('Failed to save tokens', { error });
      throw error;
    }
  }

  async getOAuth2Client(): Promise<OAuth2Client> {
    if (!this.oauth2Client) {
      await this.initializeOAuthClient();
      if (!this.oauth2Client) {
        throw new Error('Failed to initialize OAuth2Client');
      }
    }
    return this.oauth2Client;
  }

  async validateToken(): Promise<TokenValidationResult> {
    try {
      const client = await this.getOAuth2Client();
      const tokens = await this.loadTokens();
      if (!tokens || !tokens.access_token) {
        return { isValid: false, error: new Error('No token found') };
      }

      const expiresIn = (tokens.expiry_date || 0) - Date.now();

      if (expiresIn <= this.config.criticalThreshold) {
        this.emit('token.critical', this.config.service, expiresIn);
      } else if (expiresIn <= this.config.warningThreshold) {
        this.emit('token.warning', this.config.service, expiresIn);
      }

      return {
        isValid: expiresIn > 0,
        expiresIn: Math.max(0, expiresIn)
      };
    } catch (error) {
      logger.error('Token validation failed', { error });
      return {
        isValid: false,
        error: error as Error
      };
    }
  }

  async refreshToken(): Promise<TokenRefreshResult> {
    try {
      const client = await this.getOAuth2Client();
      this.lastRefreshAttempt = Date.now();
      logger.info(`Attempting token refresh for ${this.config.service}`);

      const tokens = await this.loadTokens();
      if (!tokens?.refresh_token) {
        throw new Error('No refresh token found');
      }

      const { credentials } = await client.refreshAccessToken();
      const newTokens: TokenInfo = {
        access_token: credentials.access_token!,
        refresh_token: credentials.refresh_token || tokens.refresh_token,
        expiry_date: credentials.expiry_date || undefined,
        token_type: credentials.token_type || 'Bearer',
        scope: credentials.scope?.split(' ') || tokens.scope
      };

      await this.saveTokens(newTokens);
      
      this.lastRefreshSuccess = Date.now();
      this.errorCount = 0;
      this.emit('token.refresh', this.config.service);

      return {
        success: true,
        newTokens
      };
    } catch (error) {
      this.errorCount++;
      logger.error(`Token refresh failed for ${this.config.service}`, { error });
      this.emit('token.error', this.config.service, error);

      return {
        success: false,
        error: error as Error
      };
    }
  }

  async getHealthStatus(): Promise<TokenHealthStatus> {
    try {
      const validation = await this.validateToken();
      const tokens = await this.loadTokens();

      return {
        isValid: validation.isValid,
        expiresIn: validation.expiresIn,
        refreshTokenValid: !!tokens?.refresh_token,
        lastRefreshAttempt: this.lastRefreshAttempt,
        lastRefreshSuccess: this.lastRefreshSuccess,
        errorCount: this.errorCount
      };
    } catch (error) {
      return {
        isValid: false,
        refreshTokenValid: false,
        errorCount: this.errorCount,
        error: error as Error
      };
    }
  }

  on(event: string, listener: (...args: any[]) => void): this {
    return super.on(event, listener);
  }

  once(event: string, listener: (...args: any[]) => void): this {
    return super.once(event, listener);
  }

  emit(event: string, ...args: any[]): boolean {
    return super.emit(event, ...args);
  }
}

export { DocsTokenManager };