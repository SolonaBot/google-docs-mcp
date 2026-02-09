import { google, docs_v1 } from 'googleapis';
import { DocsTokenManager } from '../token/docs-token-manager';
import logger from '../utils/logger';
import type {
  DocsApiConfig,
  CreateDocumentInput,
  UpdateDocumentInput,
  GetDocumentInput,
  ListDocumentsInput,
  ListDocumentsResponse,
  DocumentPermission
} from '../types/docs-api';

export class DocsApi {
  private docs: docs_v1.Docs;
  private drive: any;  // We'll use drive API for some operations
  private tokenManager: DocsTokenManager;

  constructor(config: DocsApiConfig) {
    this.tokenManager = new DocsTokenManager({
      service: 'docs',
      tokenPath: config.tokenPath,
      oauthKeysPath: config.oauthKeysPath,
      warningThreshold: config.warningThreshold || 3600000,  // 1 hour
      criticalThreshold: config.criticalThreshold || 900000   // 15 minutes
    });

    // Set up event handlers
    this.tokenManager.on('token.warning', (service, expiresIn) => {
      logger.warn(`Token for ${service} will expire in ${expiresIn}ms`);
    });

    this.tokenManager.on('token.critical', (service, expiresIn) => {
      logger.error(`Token for ${service} is critically close to expiry: ${expiresIn}ms`);
    });

    this.docs = google.docs('v1');
    this.drive = google.drive('v3');
  }

  async createDocument(input: CreateDocumentInput): Promise<docs_v1.Schema$Document> {
    try {
      const auth = await this.tokenManager.getOAuth2Client();

      const document = await this.docs.documents.create({
        auth,
        requestBody: {
          title: input.title
        }
      });

      if (input.content) {
        await this.docs.documents.batchUpdate({
          auth,
          documentId: document.data.documentId!,
          requestBody: {
            requests: [{
              insertText: {
                location: { index: 1 },
                text: input.content
              }
            }]
          }
        });
      }

      if (input.folderId) {
        await this.drive.files.update({
          auth,
          fileId: document.data.documentId,
          addParents: input.folderId
        });
      }

      return document.data;
    } catch (error) {
      logger.error('Failed to create document', { error });
      throw error;
    }
  }

  async updateDocument(input: UpdateDocumentInput): Promise<docs_v1.Schema$Document> {
    try {
      const auth = await this.tokenManager.getOAuth2Client();

      await this.docs.documents.batchUpdate({
        auth,
        documentId: input.documentId,
        requestBody: {
          requests: [{
            insertText: {
              location: { index: 1 },
              text: input.content
            }
          }]
        }
      });

      if (input.title) {
        await this.drive.files.update({
          auth,
          fileId: input.documentId,
          requestBody: {
            name: input.title
          }
        });
      }

      const document = await this.docs.documents.get({
        auth,
        documentId: input.documentId
      });

      return document.data;
    } catch (error) {
      logger.error('Failed to update document', { error });
      throw error;
    }
  }

  async getDocument(input: GetDocumentInput): Promise<docs_v1.Schema$Document> {
    try {
      const auth = await this.tokenManager.getOAuth2Client();

      const document = await this.docs.documents.get({
        auth,
        documentId: input.documentId
      });

      return document.data;
    } catch (error) {
      logger.error('Failed to get document', { error });
      throw error;
    }
  }

  async listDocuments(input: ListDocumentsInput = {}): Promise<ListDocumentsResponse> {
    try {
      const auth = await this.tokenManager.getOAuth2Client();

      const response = await this.drive.files.list({
        auth,
        pageSize: input.pageSize || 100,
        pageToken: input.pageToken,
        q: input.query || "mimeType='application/vnd.google-apps.document'",
        fields: 'nextPageToken, files(id, name, createdTime, modifiedTime, owners, permissions)'
      });

      return {
        documents: response.data.files,
        nextPageToken: response.data.nextPageToken
      };
    } catch (error) {
      logger.error('Failed to list documents', { error });
      throw error;
    }
  }

  async setDocumentPermissions(
    documentId: string,
    permissions: DocumentPermission[]
  ): Promise<void> {
    try {
      const auth = await this.tokenManager.getOAuth2Client();

      for (const permission of permissions) {
        await this.drive.permissions.create({
          auth,
          fileId: documentId,
          requestBody: {
            role: permission.role,
            type: permission.type,
            emailAddress: permission.emailAddress,
            domain: permission.domain
          }
        });
      }
    } catch (error) {
      logger.error('Failed to set document permissions', { error });
      throw error;
    }
  }

  async getHealthStatus() {
    return this.tokenManager.getHealthStatus();
  }
}