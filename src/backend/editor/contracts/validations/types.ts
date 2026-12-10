import { CONSTANTS } from '@root/backend/shared/utils/app-constants/types'
import z from 'zod'

const {
  theme: { variants },
} = CONSTANTS as { theme: { variants: Record<string, string> } }

const ThemeSchema = z.string().refine((theme) => Object.values(variants).includes(theme))

const StoreSchema = z.object({
  last_projects: z.array(z.string()),
  theme: z.string(),
  window: z.object({
    bounds: z.object({
      width: z.number(),
      height: z.number(),
      x: z.number(),
      y: z.number(),
    }),
  }),
  // Absent key is the signed-out state. `refreshToken` is a base64 `safeStorage` ciphertext, never the raw token.
  edge_session: z
    .object({
      refreshToken: z.string(),
    })
    .optional(),
  openai_compatible_ai: z
    .object({
      baseUrl: z.string(),
      model: z.string(),
      encryptedApiKey: z.string(),
      enabled: z.boolean(),
    })
    .optional(),
  ai_conversations: z
    .array(
      z.object({
        id: z.string(),
        projectId: z.string().optional(),
        title: z.string(),
        updatedAt: z.string(),
        messages: z.array(
          z.object({
            id: z.string(),
            role: z.enum(['user', 'assistant']),
            content: z.unknown(),
            createdAt: z.string(),
            rating: z.enum(['up', 'down']).nullish(),
          }),
        ),
      }),
    )
    .default([]),
  simulator_test_runs: z.array(z.unknown()).default([]),
  // The update check when the editor opens (DOPE-486). Manual "Check for Updates" works either way.
  auto_update_check: z.boolean(),
})

export { StoreSchema, ThemeSchema }
