#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
    CallToolRequestSchema,
    ErrorCode,
    ListToolsRequestSchema,
    McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { docs_v1 } from 'googleapis';
import docsAPI from './api/docs.js';
import { TokenManager } from '@google-mcp/shared-auth';
import { GOOGLE_ALL_SCOPES } from '@google-mcp/shared-auth';
import path from 'path';

class GoogleDocsMCP {
    private server: Server;
    private tokenManager: TokenManager | null = null;
    private authReady: Promise<void>;

    constructor() {
        this.server = new Server(
            {
                name: 'google-docs-mcp',
                version: '1.0.0',
            },
            {
                capabilities: {
                    tools: {},
                },
            }
        );

        // Initialize auth gracefully
        this.authReady = this.initializeAuth();

        this.setupToolHandlers();

        // Error handling
        this.server.onerror = (error) => console.error('[MCP Error]', error);
        process.on('SIGINT', async () => {
            await this.server.close();
            process.exit(0);
        });
    }

    private async initializeAuth() {
        try {
            const oauthKeysPath = path.join(__dirname, '../../gcp-oauth.keys.json');
            this.tokenManager = new TokenManager({
                service: 'docs',
                scopes: GOOGLE_ALL_SCOPES,
                oauthKeysPath
            });
            const oauth2Client = await this.tokenManager.getOAuth2Client();
            docsAPI.setAuth(oauth2Client);
        } catch (err) {
            console.warn('Failed to initialize Google Docs authentication:', err);
            this.tokenManager = null;
            docsAPI.setAuth(null);
        }
    }

    private setupToolHandlers() {
        this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
            tools: [
                {
                    name: 'create_document',
                    description: 'Create a new Google Doc',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            title: {
                                type: 'string',
                                description: 'Title of the document',
                            }
                        },
                        required: ['title'],
                    },
                },
                {
                    name: 'get_document',
                    description: 'Get document content',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            documentId: {
                                type: 'string',
                                description: 'ID of the document to retrieve',
                            },
                        },
                        required: ['documentId'],
                    },
                },
                {
                    name: 'update_document',
                    description: 'Update document content using batch operations',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            documentId: {
                                type: 'string',
                                description: 'ID of the document to update',
                            },
                            requests: {
                                type: 'array',
                                items: {
                                    type: 'object',
                                },
                                description: 'Array of update requests',
                            },
                        },
                        required: ['documentId', 'requests'],
                    },
                },
                {
                    name: 'delete_document',
                    description: 'Delete a document',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            documentId: {
                                type: 'string',
                                description: 'ID of the document to delete',
                            },
                        },
                        required: ['documentId'],
                    },
                },
            ],
        }));

        this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
            try {
                await this.authReady;

                if (!this.tokenManager) {
                    throw new McpError(
                        ErrorCode.InternalError,
                        'Google Docs authentication not initialized. Please run the authentication script first.'
                    );
                }

                if (!request.params.arguments) {
                    throw new McpError(ErrorCode.InvalidParams, 'Missing arguments');
                }

                switch (request.params.name) {
                    case 'create_document': {
                        const { title } = request.params.arguments as { title: string };
                        const result = await docsAPI.createDocument(title);

                        if (!result.success) {
                            throw new McpError(
                                ErrorCode.InternalError,
                                result.error?.message || 'Failed to create document'
                            );
                        }

                        return {
                            content: [{
                                type: 'text',
                                text: `Created document: ${result.data?.title} (${result.data?.documentId})`
                            }],
                        };
                    }

                    case 'get_document': {
                        const { documentId } = request.params.arguments as { documentId: string };
                        const result = await docsAPI.getDocument(documentId);

                        if (!result.success) {
                            throw new McpError(
                                ErrorCode.InternalError,
                                result.error?.message || 'Failed to get document'
                            );
                        }

                        return {
                            content: [{
                                type: 'text',
                                text: JSON.stringify(result.data, null, 2)
                            }],
                        };
                    }

                    case 'update_document': {
                        const { documentId, requests } = request.params.arguments as {
                            documentId: string;
                            requests: docs_v1.Schema$Request[];
                        };

                        const result = await docsAPI.updateDocumentContent(documentId, requests);

                        if (!result.success) {
                            throw new McpError(
                                ErrorCode.InternalError,
                                result.error?.message || 'Failed to update document'
                            );
                        }

                        return {
                            content: [{
                                type: 'text',
                                text: 'Document updated successfully'
                            }],
                        };
                    }

                    case 'delete_document': {
                        const { documentId } = request.params.arguments as { documentId: string };
                        const docs = await docsAPI['getDocsClient']();
                        await docs.documents.batchUpdate({
                            documentId: documentId,
                            requestBody: {
                                requests: [{
                                    deleteContentRange: {
                                        range: {
                                            startIndex: 1,
                                            endIndex: (await docsAPI.getDocument(documentId)).data?.body?.content?.at(-1)?.endIndex
                                        }
                                    }
                                }]
                            }
                        });

                        return {
                            content: [{
                                type: 'text',
                                text: 'Document deleted successfully'
                            }],
                        };
                    }

                    default:
                        throw new McpError(
                            ErrorCode.MethodNotFound,
                            `Unknown tool: ${request.params.name}`
                        );
                }
            } catch (error: any) {
                if (error instanceof McpError) {
                    throw error;
                }
                throw new McpError(
                    ErrorCode.InternalError,
                    error.message || 'Internal server error'
                );
            }
        });
    }

    async run() {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        console.error('Google Docs MCP server running on stdio');
    }
}

// Start the server
const server = new GoogleDocsMCP();
server.run().catch(console.error);
