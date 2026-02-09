import { docs_v1 } from 'googleapis';

export interface DocumentContent {
  content: string;
  mimeType?: string;
}

export interface DocumentMetadata {
  id: string;
  name: string;
  mimeType: string;
  createdTime: string;
  modifiedTime: string;
}

export interface BatchOperation {
  documentId: string;
  requests: docs_v1.Schema$Request[];
}

export interface DocumentRequest {
  title?: string;
  content?: DocumentContent;
  template?: string;
}

// Error types
export class DocsApiError extends Error {
  constructor(
    message: string,
    public readonly code: number,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'DocsApiError';
  }
}

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export class QuotaError extends Error {
  constructor(
    message: string,
    public readonly retryAfter?: number
  ) {
    super(message);
    this.name = 'QuotaError';
  }
}

// API Response types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: number;
    message: string;
    details?: unknown;
  };
}

// Cache types
export interface CacheConfig {
  type: 'memory' | 'redis';
  ttl: number;
  maxSize: number;
  documentCacheRules: {
    maxDocumentSize: number;
    maxCacheAge: number;
    invalidationEvents: string[];
  };
  metadataCacheRules: {
    refreshInterval: number;
    maxEntries: number;
  };
}

export interface Cache {
  get(key: string): Promise<any>;
  set(key: string, value: any, ttl?: number): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

// Quota management types
export interface QuotaConfig {
  projectQuota: {
    limit: number;
    window: number;
  };
  userQuota: {
    limit: number;
    window: number;
  };
  batchLimits: {
    maxSize: number;
    minDelay: number;
  };
}

export interface TokenBucket {
  capacity: number;
  tokens: number;
  lastRefill: number;
  refillRate: number;
}

// Performance monitoring types
export interface PerformanceMetrics {
  requestLatency: number[];
  batchSizes: number[];
  quotaUsage: number;
  cacheHitRate: number;
  errorRate: number;
}

export type DocumentOperationType = 
  | 'create'
  | 'read'
  | 'update'
  | 'delete'
  | 'batch'
  | 'list';

export interface OperationMetrics {
  type: DocumentOperationType;
  duration: number;
  timestamp: number;
  success: boolean;
  errorType?: string;
}