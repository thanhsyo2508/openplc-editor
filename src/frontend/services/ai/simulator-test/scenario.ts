import { z } from 'zod'

const ForceValueSchema = z.union([z.boolean(), z.number().finite(), z.string().max(128)])
const VariableMapSchema = z.record(z.string().min(1).max(128), ForceValueSchema)

export const SimulatorTestScenarioSchema = z.object({
  name: z.string().min(1).max(120),
  pouName: z.string().min(1).max(128),
  steps: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        inputs: VariableMapSchema.default({}),
        expect: VariableMapSchema.default({}),
        waitMs: z.number().int().min(0).max(30000).optional(),
        timeoutMs: z.number().int().min(100).max(30000).optional(),
      }),
    )
    .min(1)
    .max(20),
})

export type SimulatorTestScenario = z.infer<typeof SimulatorTestScenarioSchema>

export function matchesSimulatorTestValue(actual: string, expected: boolean | number | string): boolean {
  const actualValue = actual.trim().replace(/^"(.*)"$/, '$1')
  const expectedValue = typeof expected === 'boolean' ? (expected ? 'TRUE' : 'FALSE') : String(expected).trim()

  return actualValue.toUpperCase() === expectedValue.replace(/^"(.*)"$/, '$1').toUpperCase()
}
