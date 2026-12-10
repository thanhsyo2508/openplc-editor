import { TStoreType } from '@root/backend/editor/contracts/types/modules/store'
import Store from 'electron-store'

export const store = new Store<TStoreType>({
  schema: {
    last_projects: {
      type: 'array',
      items: {
        type: 'string',
      },
      maxItems: 10,
      uniqueItems: true,
    },
    theme: {
      type: 'string',
    },
    window: {
      type: 'object',
      properties: {
        /**
         * Schema definition for the 'bounds' property within the 'window'.
         */
        bounds: {
          type: 'object',
          properties: {
            /**
             * Schema definition for the 'width' property within the 'bounds'.
             */
            width: {
              type: 'number',
            },
            /**
             * Schema definition for the 'height' property within the 'bounds'.
             */
            height: {
              type: 'number',
            },
            /**
             * Schema definition for the 'x' property within the 'bounds'.
             */
            x: {
              type: 'number',
            },
            /**
             * Schema definition for the 'y' property within the 'bounds'.
             */
            y: {
              type: 'number',
            },
          },
        },
      },
    },
    // Deliberately absent from `defaults`: no key at all is the signed-out state.
    edge_session: {
      type: 'object',
      properties: {
        refreshToken: {
          type: 'string',
        },
      },
      required: ['refreshToken'],
    },
    openai_compatible_ai: {
      type: 'object',
      properties: {
        baseUrl: { type: 'string' },
        model: { type: 'string' },
        encryptedApiKey: { type: 'string' },
        enabled: { type: 'boolean' },
      },
      required: ['baseUrl', 'model', 'encryptedApiKey', 'enabled'],
    },
    ai_conversations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          projectId: { type: 'string' },
          title: { type: 'string' },
          updatedAt: { type: 'string' },
          messages: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                role: { type: 'string', enum: ['user', 'assistant'] },
                content: {},
                createdAt: { type: 'string' },
                rating: { type: 'string', enum: ['up', 'down'] },
              },
              required: ['id', 'role', 'content', 'createdAt'],
            },
          },
        },
        required: ['id', 'title', 'updatedAt', 'messages'],
      },
      default: [],
    },
    simulator_test_runs: { type: 'array', items: {}, default: [] },
    auto_update_check: {
      type: 'boolean',
    },
  },
  defaults: {
    last_projects: [],
    theme: 'light',
    window: {
      bounds: {
        width: 1440,
        height: 768,
        x: 0,
        y: 0,
      },
    },
    ai_conversations: [],
    simulator_test_runs: [],
    auto_update_check: true,
  },
})
