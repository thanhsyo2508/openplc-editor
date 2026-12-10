import { v4 as uuidv4 } from 'uuid'

import type { CompilerPort, DebuggerPort, PLCProjectData, SimulatorPort } from '../../../../middleware/shared/ports'
import type { OpenPLCStore } from '../../../store'
import { parseDebugMap } from '../../../utils/debug-parser'
import { walkDebugResponse } from '../../../utils/debug-response-walker'
import { buildDebugVariableTreeMap, debugMapToEntries } from '../../../utils/debugger-session'
import { encodeForceValue } from '../../../utils/variable-sizes'
import { generateLadderLayoutMetadata, type ProjectStTranspiler, transpileProjectToST } from '../graphical-context'
import { matchesSimulatorTestValue, type SimulatorTestScenario, SimulatorTestScenarioSchema } from './scenario'

const SIMULATOR_BOARD = 'OpenPLC Simulator'
const MAX_ST_SNAPSHOT = 100_000
const POLL_INTERVAL_MS = 100
const MAX_SCENARIO_MS = 60_000

type TestSample = { elapsedMs: number; values: Record<string, string> }
type TestStepResult = {
  name: string
  inputs: Record<string, boolean | number | string>
  expected: Record<string, boolean | number | string>
  passed: boolean
  elapsedMs: number
  samples: TestSample[]
  error?: string
}

export type SimulatorTestRun = {
  id: string
  projectPath: string
  projectName: string
  pouName: string
  name: string
  createdAt: string
  durationMs: number
  status: 'passed' | 'failed' | 'error' | 'blocked'
  summary: string
  stSnapshot: string
  ladderDiagram: string
  steps: TestStepResult[]
}

type SimulatorTestDeps = {
  store: OpenPLCStore
  compiler: CompilerPort
  simulator: SimulatorPort
  debugger: DebuggerPort
  transpileProject?: ProjectStTranspiler
  signal?: AbortSignal
}

const toToolText = (run: SimulatorTestRun): string =>
  JSON.stringify({
    id: run.id,
    status: run.status,
    summary: run.summary,
    durationMs: run.durationMs,
    pouName: run.pouName,
    stSnapshot: run.stSnapshot,
    ladderDiagram: run.ladderDiagram,
    steps: run.steps,
  })

function equalExpected(actual: Record<string, string>, expected: Record<string, boolean | number | string>): boolean {
  return Object.entries(expected).every(
    ([name, value]) => actual[name] !== undefined && matchesSimulatorTestValue(actual[name], value),
  )
}

function getNodeMap(
  projectData: PLCProjectData,
  state: ReturnType<OpenPLCStore['getState']>,
  debugContent: string,
  pouName: string,
) {
  const debugMap = parseDebugMap(debugContent)
  if (!debugMap) throw new Error('The simulator build did not produce a readable debug map.')
  const result = buildDebugVariableTreeMap(
    projectData.pous,
    projectData.configurations.resource.instances,
    debugMapToEntries(debugMap),
    { dataTypes: projectData.dataTypes, pous: projectData.pous },
    state.libraries.system,
  )
  const pou = projectData.pous.find((item) => item.name.toLowerCase() === pouName.toLowerCase())
  if (!pou || pou.pouType !== 'program') throw new Error(`Program POU "${pouName}" was not found.`)

  const nodes = new Map<string, { index: number; type: string; isInput: boolean }>()
  for (const variable of pou.interface?.variables ?? []) {
    const node = result.treeMap.get(`${pou.name}:${variable.name}`)
    if (node?.debugIndex !== undefined && !node.isComplex) {
      nodes.set(variable.name.toLowerCase(), {
        index: node.debugIndex,
        type: node.type,
        isInput: variable.class === 'input',
      })
    }
  }
  return nodes
}

function parseRequest(input: unknown): SimulatorTestScenario {
  const parsed = SimulatorTestScenarioSchema.safeParse(input)
  if (!parsed.success)
    throw new Error(`Invalid test scenario: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`)
  const estimatedMs = parsed.data.steps.reduce(
    (sum, step) => sum + (step.timeoutMs ?? (Object.keys(step.expect).length ? 2000 : (step.waitMs ?? 100))),
    0,
  )
  if (estimatedMs > MAX_SCENARIO_MS)
    throw new Error(`Test scenario exceeds the ${MAX_SCENARIO_MS / 1000}-second run limit.`)
  return parsed.data
}

/** Runs a bounded test only on the in-process simulator and persists the trace for this project. */
export async function runSimulatorTest(
  input: unknown,
  deps: SimulatorTestDeps,
): Promise<{ success: boolean; message: string }> {
  let scenario: SimulatorTestScenario
  try {
    scenario = parseRequest(input)
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : String(error) }
  }

  const state = deps.store.getState()
  const projectPath = state.project.meta.path
  const projectData = state.projectActions.getCompileReadyProjectData()
  const projectName = state.project.meta.name
  const id = uuidv4()
  const startedAt = Date.now()
  const run: SimulatorTestRun = {
    id,
    projectPath,
    projectName,
    pouName: scenario.pouName,
    name: scenario.name,
    createdAt: new Date(startedAt).toISOString(),
    durationMs: 0,
    status: 'blocked',
    summary: '',
    stSnapshot: '',
    ladderDiagram: '',
    steps: [],
  }
  let started = false
  let connected = false
  const forced = new Map<number, string>()

  const saveRun = async () => {
    run.durationMs = Date.now() - startedAt
    try {
      const saved = await window.bridge.simulatorTestRunSave(run)
      if (!saved?.success) run.summary += ` Run history could not be saved: ${saved?.error ?? 'Unknown storage error.'}`
    } catch (error) {
      run.summary += ` Run history could not be saved: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  const checkCancelled = () => {
    if (deps.signal?.aborted) throw new Error('Simulator test was cancelled.')
  }

  try {
    if (!projectPath) throw new Error('Save the project before running a simulator test.')
    if (deps.simulator.isRunning()) throw new Error('Stop the current simulator run before starting a test.')
    if (deps.debugger.isConnected() || state.deviceConnection.status === 'connected') {
      throw new Error('Disconnect the active PLC/debugger session first; the test runner is simulator-only.')
    }

    const pou = projectData.pous.find((item) => item.name.toLowerCase() === scenario.pouName.toLowerCase())
    if (!pou || pou.pouType !== 'program') throw new Error(`Program POU "${scenario.pouName}" was not found.`)
    const instances = projectData.configurations.resource.instances.filter(
      (instance) => instance.program.toLowerCase() === pou.name.toLowerCase(),
    )
    if (instances.length !== 1) {
      throw new Error(
        instances.length === 0
          ? `"${pou.name}" has no instance in Resources, so no task calls it.`
          : `"${pou.name}" has multiple instances; select one instance before testing.`,
      )
    }
    const task = projectData.configurations.resource.tasks.find((item) => item.name === instances[0].task)
    if (!task || task.triggering !== 'Cyclic') {
      throw new Error(`"${pou.name}" is not assigned to a cyclic task; verify its Resources task assignment.`)
    }

    const flow = state.ladderFlows.find((item) => item.name.toLowerCase() === pou.name.toLowerCase())
    run.ladderDiagram = flow
      ? generateLadderLayoutMetadata(flow).slice(0, MAX_ST_SNAPSHOT)
      : 'No Ladder flow is attached to this POU.'
    run.stSnapshot = (await transpileProjectToST(projectData, deps.transpileProject))?.slice(0, MAX_ST_SNAPSHOT) ?? ''

    checkCancelled()
    run.status = 'error'
    let firmwarePath: string | undefined
    const compile = await deps.compiler.compileProgram(
      {
        projectData,
        boardTarget: SIMULATOR_BOARD,
        projectPath,
        isSimulator: true,
        compileOnly: false,
        runtimeIpAddress: null,
        runtimeJwtToken: null,
      },
      (event) => {
        if (event.firmwarePath) firmwarePath = event.firmwarePath
      },
    )
    if (!compile.success || !firmwarePath) throw new Error(compile.error ?? 'Simulator build produced no firmware.')
    checkCancelled()

    let debugFile = await deps.debugger.readDebugFile(projectPath, SIMULATOR_BOARD)
    if (!debugFile.success || !debugFile.content) {
      const debugBuild = await deps.compiler.compileForDebug(
        { projectData, boardTarget: SIMULATOR_BOARD, projectPath },
        () => undefined,
      )
      if (!debugBuild.success) throw new Error(debugBuild.error ?? 'Debug build failed.')
      debugFile = await deps.debugger.readDebugFile(projectPath, SIMULATOR_BOARD)
    }
    if (!debugFile.success || !debugFile.content)
      throw new Error(debugFile.error ?? 'Simulator debug map is unavailable.')

    const nodeMap = getNodeMap(projectData, state, debugFile.content, pou.name)
    const requestedNames = new Set<string>()
    for (const step of scenario.steps) {
      Object.keys(step.inputs).forEach((name) => requestedNames.add(name.toLowerCase()))
      Object.keys(step.expect).forEach((name) => requestedNames.add(name.toLowerCase()))
    }
    for (const name of requestedNames) {
      if (!nodeMap.has(name))
        throw new Error(`Variable "${name}" is not present in the simulator debug map for "${pou.name}".`)
    }
    for (const step of scenario.steps) {
      for (const name of Object.keys(step.inputs)) {
        if (!nodeMap.get(name.toLowerCase())?.isInput) {
          throw new Error(`"${name}" is not declared as an Input of "${pou.name}"; the test runner only forces inputs.`)
        }
      }
    }

    const loadResult = await deps.simulator.loadFirmware(firmwarePath)
    if (!loadResult.success) throw new Error(loadResult.error ?? 'Could not start the simulator.')
    started = true
    const connectResult = await deps.debugger.connect()
    if (!connectResult.success) throw new Error(connectResult.error ?? 'Could not connect to simulator debugger.')
    connected = true

    const names = [...requestedNames]
    const nodes = names.map((name) => ({ name, ...nodeMap.get(name)! }))
    const indexes = [...new Set(nodes.map((node) => node.index))]
    const byIndex = new Map(nodes.map((node) => [node.index, node]))
    const readValues = async (): Promise<Record<string, string>> => {
      if (!indexes.length) return {}
      const response = await deps.debugger.getVariablesList(indexes)
      if (!response.success || !response.data) throw new Error(response.error ?? 'Simulator variable read failed.')
      const values: Record<string, string> = {}
      walkDebugResponse({
        requested: indexes,
        payload: new Uint8Array(response.data),
        lastIndex: response.lastIndex,
        endian: 'le',
        typeOf: (index) => {
          const meta = byIndex.get(index)
          return meta ? { type: meta.type, meta } : undefined
        },
        emit: ({ value, meta }) => {
          values[meta.name.toLowerCase()] = value
        },
      })
      return values
    }
    const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

    for (const step of scenario.steps) {
      checkCancelled()
      const inputNames = Object.keys(step.inputs)
      for (const name of inputNames) {
        const node = nodeMap.get(name.toLowerCase())!
        const value = step.inputs[name]
        const result = await deps.debugger.setVariable(node.index, true, encodeForceValue(String(value), node.type))
        if (!result.success) throw new Error(result.error ?? `Could not force input "${name}".`)
        forced.set(node.index, node.type)
      }

      const expected = Object.fromEntries(
        Object.entries(step.expect).map(([name, value]) => [name.toLowerCase(), value]),
      )
      const startedStep = Date.now()
      const timeoutMs = Object.keys(expected).length ? (step.timeoutMs ?? 2000) : (step.waitMs ?? 100)
      const result: TestStepResult = {
        name: step.name,
        inputs: step.inputs,
        expected: step.expect,
        passed: false,
        elapsedMs: 0,
        samples: [],
      }
      if (Object.keys(expected).length === 0) {
        await wait(timeoutMs)
        checkCancelled()
        const values = await readValues()
        result.samples.push({
          elapsedMs: Date.now() - startedAt,
          values: Object.fromEntries(names.map((name) => [name, values[name] ?? 'ERR'])),
        })
        result.passed = true
        result.elapsedMs = Date.now() - startedStep
      } else
        do {
          checkCancelled()
          const values = await readValues()
          const sample: TestSample = {
            elapsedMs: Date.now() - startedAt,
            values: Object.fromEntries(names.map((name) => [name, values[name] ?? 'ERR'])),
          }
          if (result.samples.length < 30) result.samples.push(sample)
          result.passed = equalExpected(values, expected)
          result.elapsedMs = Date.now() - startedStep
          if (result.passed || Date.now() - startedStep >= timeoutMs) break
          await wait(Math.min(POLL_INTERVAL_MS, timeoutMs - (Date.now() - startedStep)))
        } while (result.elapsedMs < timeoutMs)

      if (!result.passed && Object.keys(expected).length) {
        result.error = `Expected ${JSON.stringify(step.expect)} before ${timeoutMs} ms; last sample was ${JSON.stringify(result.samples.at(-1)?.values ?? {})}.`
      }
      run.steps.push(result)
      if (!result.passed) {
        run.status = 'failed'
        run.summary = `Step "${step.name}" timed out waiting for expected values.`
        break
      }
    }

    if (run.status !== 'failed') {
      run.status = 'passed'
      run.summary = `All ${run.steps.length} test steps passed.`
    }
  } catch (error) {
    if (run.status !== 'blocked') run.status = 'error'
    run.summary = error instanceof Error ? error.message : String(error)
  } finally {
    for (const [index, type] of forced) {
      try {
        await deps.debugger.setVariable(index, false, encodeForceValue('0', type))
      } catch {
        // Stop below clears simulator force state even if a release request failed.
      }
    }
    if (connected) await deps.debugger.disconnect().catch(() => ({ success: false }))
    if (started) await deps.simulator.stop().catch(() => ({ success: false }))
    await saveRun()
  }

  return { success: true, message: toToolText(run) }
}

export async function readSimulatorTestHistory(
  projectPath: string,
  runId?: string,
): Promise<{ success: boolean; message: string }> {
  try {
    const runs = await window.bridge.simulatorTestRunsList({ projectPath, runId })
    return { success: true, message: JSON.stringify(runs) }
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : String(error) }
  }
}
