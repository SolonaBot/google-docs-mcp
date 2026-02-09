/// <reference types="@jest/globals" />

const { writeFile } = require('fs/promises');
const setup = require('../test/setup');
const { DocsApi } = require('./docs-api');

// Mock the googleapis
jest.mock('googleapis', () => {
  const mockDocs = {
    documents: {
      create: jest.fn(),
      get: jest.fn(),
      batchUpdate: jest.fn()
    }
  };

  const mockDrive = {
    files: {
      update: jest.fn(),
      list: jest.fn()
    },
    permissions: {
      create: jest.fn()
    }
  };

  return {
    google: {
      docs: jest.fn(() => mockDocs),
      drive: jest.fn(() => mockDrive)
    }
  };
});

describe('DocsApi', () => {
  let api: any;
  const mockDocument = {
    documentId: 'test-doc-id',
    title: 'Test Document',
    body: { content: [] }
  };

  beforeEach(async () => {
    await setup.setupTestEnvironment();

    // Create test OAuth keys
    await writeFile(setup.TEST_CONFIG.oauthKeysPath, JSON.stringify({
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

    await writeFile(setup.TEST_CONFIG.tokenPath, JSON.stringify(initialTokens));
    
    api = new DocsApi(setup.TEST_CONFIG);
  });

  afterEach(async () => {
    jest.clearAllMocks();
    await setup.cleanupTestEnvironment();
  });

  it('should create a document successfully', async () => {
    const { google } = require('googleapis');
    const docs = google.docs();
    docs.documents.create.mockResolvedValueOnce({
      data: mockDocument
    });

    const result = await api.createDocument({
      title: 'Test Document',
      content: 'Test content'
    });

    expect(result).toEqual(mockDocument);
    expect(docs.documents.create).toHaveBeenCalled();
    expect(docs.documents.batchUpdate).toHaveBeenCalled();
  });

  it('should update a document successfully', async () => {
    const { google } = require('googleapis');
    const docs = google.docs();
    docs.documents.get.mockResolvedValueOnce({
      data: mockDocument
    });

    const result = await api.updateDocument({
      documentId: 'test-doc-id',
      content: 'Updated content',
      title: 'Updated Title'
    });

    expect(result).toEqual(mockDocument);
    expect(docs.documents.batchUpdate).toHaveBeenCalled();
    const drive = google.drive();
    expect(drive.files.update).toHaveBeenCalled();
  });

  it('should get a document successfully', async () => {
    const { google } = require('googleapis');
    const docs = google.docs();
    docs.documents.get.mockResolvedValueOnce({
      data: mockDocument
    });

    const result = await api.getDocument({
      documentId: 'test-doc-id'
    });

    expect(result).toEqual(mockDocument);
    expect(docs.documents.get).toHaveBeenCalled();
  });

  it('should list documents successfully', async () => {
    const { google } = require('googleapis');
    const drive = google.drive();
    const mockFiles = [{
      id: 'doc1',
      name: 'Document 1'
    }, {
      id: 'doc2',
      name: 'Document 2'
    }];

    drive.files.list.mockResolvedValueOnce({
      data: {
        files: mockFiles,
        nextPageToken: 'next-token'
      }
    });

    const result = await api.listDocuments({
      pageSize: 10,
      query: "name contains 'Test'"
    });

    expect(result.documents).toEqual(mockFiles);
    expect(result.nextPageToken).toBe('next-token');
    expect(drive.files.list).toHaveBeenCalledWith(expect.objectContaining({
      pageSize: 10,
      q: expect.stringContaining("name contains 'Test'")
    }));
  });

  it('should set document permissions successfully', async () => {
    const { google } = require('googleapis');
    const drive = google.drive();
    drive.permissions.create.mockResolvedValueOnce({});

    await api.setDocumentPermissions('test-doc-id', [{
      role: 'reader',
      type: 'user',
      emailAddress: 'test@example.com'
    }]);

    expect(drive.permissions.create).toHaveBeenCalledWith(expect.objectContaining({
      fileId: 'test-doc-id',
      requestBody: expect.objectContaining({
        role: 'reader',
        type: 'user',
        emailAddress: 'test@example.com'
      })
    }));
  });

  it('should get health status successfully', async () => {
    const status = await api.getHealthStatus();
    
    expect(status).toEqual(expect.objectContaining({
      isValid: true,
      refreshTokenValid: true,
      errorCount: 0
    }));
  });
});