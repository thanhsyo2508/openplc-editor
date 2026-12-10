import { matchesSimulatorTestValue, SimulatorTestScenarioSchema } from '../scenario'

describe('simulator test scenario', () => {
  it('accepts bounded input/output steps and rejects oversized plans', () => {
    expect(
      SimulatorTestScenarioSchema.safeParse({
        name: 'Motor start',
        pouName: 'Main',
        steps: [{ name: 'Start', inputs: { Start: true }, expect: { Motor: true }, timeoutMs: 1000 }],
      }).success,
    ).toBe(true)
    expect(
      SimulatorTestScenarioSchema.safeParse({ name: 'Too long', pouName: 'Main', steps: Array(21).fill({ name: 'x' }) })
        .success,
    ).toBe(false)
  })

  it.each([
    ['TRUE', true],
    ['false', false],
    ['42', 42],
    ['"Running"', 'running'],
  ])('matches simulator value %s', (actual, expected) => {
    expect(matchesSimulatorTestValue(actual, expected)).toBe(true)
  })
})
