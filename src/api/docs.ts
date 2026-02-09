import { docs_v1 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import {
  ApiResponse,
  DocsApiError,
  QuotaError
} from '../types/index.js';

export class GoogleDocsAPI {
  private static instance: GoogleDocsAPI;
  private oauth2Client: OAuth2Client | null;
  private docsClient: docs_v1.Docs | undefined;

  private constructor(oauth2Client: OAuth2Client | null) {
    this.oauth2Client = oauth2Client;
  }

  public static getInstance(oauth2Client?: OAuth2Client | null): GoogleDocsAPI {
    if (!GoogleDocsAPI.instance) {
      GoogleDocsAPI.instance = new GoogleDocsAPI(oauth2Client || null);
    }
    return GoogleDocsAPI.instance;
  }

  public setAuth(oauth2Client: OAuth2Client | null) {
    this.oauth2Client = oauth2Client;
    // Reset client to force re-initialization
    this.docsClient = undefined;
  }

  private async getDocsClient(): Promise<docs_v1.Docs> {
    if (!this.docsClient) {
      if (!this.oauth2Client) {
        throw new Error('Authentication not initialized. Please run the refresh script to authorize.');
      }
      this.docsClient = new docs_v1.Docs({ auth: this.oauth2Client });
    }
    return this.docsClient;
  }

  /**
   * Calculates the insertion index based on the provided options.
   * @param doc The Google Docs document object.
   * @param options Options to specify the insertion point.
   */
  private calculateIndex(doc: docs_v1.Schema$Document, options: { afterText?: string; beforeText?: string; atStart?: boolean; atEnd?: boolean; }): number {
    if (options.atStart) {
      return 1;
    }

    if (options.atEnd && doc.body?.content) {
      return doc.body.content[doc.body.content.length - 1].endIndex || 1;
    }

    if (options.afterText && doc.body?.content) {
      for (const element of doc.body.content) {
        if (element.paragraph?.elements) {
          for (const pElement of element.paragraph.elements) {
            if (pElement.textRun?.content?.includes(options.afterText)) {
              return pElement.endIndex || 1;
            }
          }
        }
      }
    }

    if (options.beforeText && doc.body?.content) {
      for (const element of doc.body.content) {
        if (element.paragraph?.elements) {
          for (const pElement of element.paragraph.elements) {
            if (pElement.textRun?.content?.includes(options.beforeText)) {
              return pElement.startIndex || 1;
            }
          }
        }
      }
    }

    return 1; // Default to the beginning of the document
  }

  /**
   * Creates a request to insert text at a specific index.
   * @param text The text to insert.
   * @param index The index at which to insert the text.
   */
  insertText(text: string, index: number): docs_v1.Schema$Request {
    return {
      insertText: {
        text: text,
        location: {
          index: index,
        },
      },
    };
  }

  /**
   * Creates a request to update the text style within a given range.
   * @param range The range to update.
   * @param style The new text style.
   */
  updateTextStyle(range: docs_v1.Schema$Range, style: docs_v1.Schema$TextStyle): docs_v1.Schema$Request {
    return {
      updateTextStyle: {
        range: range,
        textStyle: style,
        fields: Object.keys(style).join(','), // Dynamically generate fields string
      },
    };
  }

  /**
   * Creates a request to update the paragraph style within a given range.
   * @param range The range to update.
   * @param style The new paragraph style.
   */
  updateParagraphStyle(range: docs_v1.Schema$Range, style: docs_v1.Schema$ParagraphStyle): docs_v1.Schema$Request {
    return {
      updateParagraphStyle: {
        range: range,
        paragraphStyle: style,
        fields: Object.keys(style).join(','), // Dynamically generate fields string
      },
    };
  }

  /**
   * Creates a request to insert a table at a specific index.
   * @param rows The number of rows in the table.
   * @param columns The number of columns in the table.
   * @param index The index at which to insert the table.
   */
  insertTable(rows: number, columns: number, index: number): docs_v1.Schema$Request {
    return {
      insertTable: {
        rows: rows,
        columns: columns,
        location: {
          index: index,
        },
      },
    };
  }

  /**
   * Creates a request to update the style of a table cell.
   * @param tableStart The starting index of the table.
   * @param rowIndex The row index of the cell.
   * @param columnIndex The column index of the cell.
   * @param style The new table cell style.
   */
  updateTableCellStyle(tableStart: number, rowIndex: number, columnIndex: number, style: docs_v1.Schema$TableCellStyle): docs_v1.Schema$Request {
    return {
      updateTableCellStyle: {
        tableRange: {
          tableCellLocation: {
            tableStartLocation: {
              index: tableStart,
            },
            rowIndex: rowIndex,
            columnIndex: columnIndex,
          },
          rowSpan: 1,
          columnSpan: 1,
        },
        tableCellStyle: style,
        fields: Object.keys(style).join(','), // Dynamically generate fields string
      },
    };
  }

  /**
   * Create a new Google Doc
   */
  public async createDocument(title: string = 'Untitled Document'): Promise<ApiResponse<docs_v1.Schema$Document>> {
    try {
      console.log('Creating document with title:', title);
      const docs = await this.getDocsClient();
      console.log('Docs client obtained, making API call...');
      const response = await docs.documents.create({
        requestBody: {
          title: title
        }
      });
      console.log('Document created successfully:', response.data.documentId);

      return {
        success: true,
        data: response.data
      };
    } catch (error: any) {
      console.log('Error creating document:', error.message, error.response?.data);
      return this.handleApiError(error);
    }
  }

  /**
   * Get document content and metadata
   */
  public async getDocument(documentId: string): Promise<ApiResponse<docs_v1.Schema$Document>> {
    try {
      const docs = await this.getDocsClient();
      const response = await docs.documents.get({ documentId });

      return {
        success: true,
        data: response.data
      };
    } catch (error: any) {
      return this.handleApiError(error);
    }
  }

  /**
   * Update document content using batch operations
   */
  public async updateDocumentContent(documentId: string, requests: docs_v1.Schema$Request[]): Promise<ApiResponse<void>> {
    try {
      const docs = await this.getDocsClient();

      // Check quota limits
      if (requests.length > 50) {
        throw new QuotaError('Batch size exceeds maximum limit of 50 requests', 60);
      }

      await docs.documents.batchUpdate({
        documentId: documentId,
        requestBody: {
          requests: requests
        }
      });

      return { success: true };
    } catch (error: any) {
      return this.handleApiError(error);
    }
  }

  /**
   * Process batch operations with retries
   */
  public async processBatchWithRetry(
    documentId: string,
    requests: docs_v1.Schema$Request[],
    maxRetries: number = 3
  ): Promise<ApiResponse<void>> {
    let retryCount = 0;
    let lastError: Error | null = null;

    while (retryCount < maxRetries) {
      try {
        return await this.updateDocumentContent(documentId, requests);
      } catch (error: any) {
        lastError = error;

        if (error instanceof QuotaError) {
          const retryDelay = error.retryAfter ? error.retryAfter * 1000 : Math.pow(2, retryCount) * 1000;
          await new Promise(resolve => setTimeout(resolve, retryDelay));
        } else {
          await new Promise(resolve =>
            setTimeout(resolve, Math.pow(2, retryCount) * 1000)
          );
        }

        retryCount++;
      }
    }

    return {
      success: false,
      error: {
        code: 500,
        message: 'Max retries exceeded',
        details: lastError
      }
    };
  }

  /**
   * Convert API errors to standardized format
   */
  private handleApiError(error: any): ApiResponse<any> {
    if (error.response) {
      const { status, data } = error.response;
      return {
        success: false,
        error: {
          code: status,
          message: data.error.message,
          details: data.error
        }
      };
    }

    if (error instanceof QuotaError) {
      return {
        success: false,
        error: {
          code: 429,
          message: error.message,
          details: { retryAfter: error.retryAfter }
        }
      };
    }

    return {
      success: false,
      error: {
        code: 500,
        message: error.message || 'Internal server error',
        details: error
      }
    };
  }
}

// Export a default instance
export default GoogleDocsAPI.getInstance(null);