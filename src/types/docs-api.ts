import { docs_v1 } from 'googleapis';

export interface DocumentContent {
  title?: string;
  body?: string;
}

export interface CreateDocumentInput {
  title: string;
  content?: string;
  folderId?: string;
}

export interface UpdateDocumentInput {
  documentId: string;
  content: string;
  title?: string;
}

export interface GetDocumentInput {
  documentId: string;
}

export interface ListDocumentsInput {
  pageSize?: number;
  pageToken?: string;
  query?: string;
}

export interface ListDocumentsResponse {
  documents: docs_v1.Schema$Document[];
  nextPageToken?: string;
}

export interface DocsApiConfig {
  tokenPath: string;
  oauthKeysPath: string;
  warningThreshold?: number;
  criticalThreshold?: number;
}

export interface DocumentPermission {
  role: 'owner' | 'organizer' | 'fileOrganizer' | 'writer' | 'commenter' | 'reader';
  type: 'user' | 'group' | 'domain' | 'anyone';
  emailAddress?: string;
  domain?: string;
}