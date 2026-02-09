import type { OAuth2Client } from 'google-auth-library';

export interface TokenManagerConfig {
  service: string;
  tokenPath: string;
  oauthKeysPath: string;
  warningThreshold: number;
  criticalThreshold: number;
}

export interface TokenInfo {
  access_token: string;
  refresh_token?: string;
  expiry_date?: number;
  token_type?: string;
  scope?: string[];
}

export interface TokenValidationResult {
  isValid: boolean;
  expiresIn?: number;
  error?: Error;
}

export interface TokenRefreshResult {
  success: boolean;
  newTokens?: TokenInfo;
  error?: Error;
}

export interface TokenHealthStatus {
  isValid: boolean;
  expiresIn?: number;
  refreshTokenValid: boolean;
  lastRefreshAttempt?: number;
  lastRefreshSuccess?: number;
  errorCount: number;
  error?: Error;
}

export type { OAuth2Client };