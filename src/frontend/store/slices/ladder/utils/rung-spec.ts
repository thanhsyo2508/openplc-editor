import { Edge, Node } from '@xyflow/react'

import type { PLCVariable } from '../../../../../middleware/shared/ports/types'
import {
  buildEdge,
  EMPTY_LABEL_SOURCE,
  type LadderLabelSource,
  relayoutRung,
} from '../../../../../middleware/shared/utils/ladder-layout'
import {
  defaultCustomNodesStyles,
  nodesBuilder,
} from '../../../../components/_atoms/graphical-editor/ladder/node-builders'
import type {
  BasicNodeData,
  BlockNodeData,
  BlockVariant,
  LadderBlockConnectedVariables,
  ParallelNode,
} from '../../../../components/_atoms/graphical-editor/ladder/utils/types'
import { getLiteralType } from '../../../../utils/keywords'
import { newGraphicalEditorNodeID } from '../../../../utils/new-graphical-editor-node-id'
import { validateVariableType } from '../../../../utils/PLC/validate-variable-type'
import { RungLadderState } from '../types'

/** Re-exported so `adapters` code (the AI tool executor) can reference the block-resolution
 *  type without importing `components` directly — `adapters -> components` is forbidden by
 *  `validate:arch`, but this file already has the `KNOWN_EXCEPTIONS` entry for it. */
export type { BlockVariant }

/** The UI's default rung viewport — see `[workspace]/editor/graphical/ladder/index.tsx`. */
const DEFAULT_BOUNDS: [number, number] = [300, 100]

export type LadderContactVariant = 'default' | 'negated' | 'risingEdge' | 'fallingEdge'
export type LadderCoilVariant = LadderContactVariant | 'set' | 'reset'

export type ContactElementSpec = { kind: 'contact'; variable: string; variant?: LadderContactVariant }
export type CoilElementSpec = { kind: 'coil'; variable: string; variant?: LadderCoilVariant }
/** `variable` is a variable name or, on an input pin, an IEC literal such as `T#5s`. */
export type BlockPinBinding = { pin: string; variable: string }
export type BlockElementSpec = {
  kind: 'block'
  blockType: string
  instanceName?: string
  pins?: BlockPinBinding[]
}
/** A branch path is currently linear; nested parallel groups are intentionally excluded. */
export type LadderLinearElementSpec = ContactElementSpec | CoilElementSpec | BlockElementSpec
export type ParallelElementSpec = { kind: 'parallel'; branches: [LadderLinearElementSpec[], LadderLinearElementSpec[]] }
export type LadderElementSpec = LadderLinearElementSpec | ParallelElementSpec

export type RungSpec = {
  comment?: string
  elements: LadderElementSpec[]
  /** Set by rungToSpec when the rung has a parallel branch it can't represent yet (Phase 2). */
  truncated?: boolean
}

// Stricter than `getLiteralType`: the pin text is emitted verbatim into ST, so an unescaped quote would end the string early.
const IEC_STRING_LITERAL = /^'(?:[^'$\r\n]|\$(?:[$'LNPRTlnprt]|[0-9A-Fa-f]{2}))*'$/

const findVariable = (variables: PLCVariable[], name: string): PLCVariable | undefined =>
  variables.find((v) => v.name.toLowerCase() === name.toLowerCase())

function buildRailNodes(rungId: string, defaultBounds: [number, number]) {
  const { powerRail } = defaultCustomNodesStyles
  const leftRail = nodesBuilder.powerRail({
    id: `left-rail-${rungId}`,
    posX: 0,
    posY: defaultBounds[1] / 2 - powerRail.height / 2,
    connector: 'right',
    handleX: powerRail.width,
    handleY: defaultBounds[1] / 2,
  })
  const rightRail = nodesBuilder.powerRail({
    id: `right-rail-${rungId}`,
    posX: defaultBounds[0],
    posY: defaultBounds[1] / 2 - powerRail.height / 2,
    connector: 'left',
    handleX: defaultBounds[0] - powerRail.width,
    handleY: defaultBounds[1] / 2,
  })
  return { leftRail, rightRail }
}

/** The first input handle and first output handle are a block's rail connectors and can
 *  never be bound to a variable directly (see block.tsx / variable-block/index.ts) — e.g.
 *  for TON that's IN/Q, bindable pins are PT/ET. Errors are pushed to `errors` rather than
 *  thrown so the caller can report every problem in the spec at once. */
function resolvePinBindings(
  blockNode: ReturnType<typeof nodesBuilder.block>,
  blockVariant: BlockVariant,
  pins: BlockPinBinding[] | undefined,
  variables: PLCVariable[],
  blockTypeName: string,
  elementNumber: number,
  errors: string[],
): LadderBlockConnectedVariables {
  if (!pins || pins.length === 0) return []

  const railInputId = blockNode.data.inputHandles[0]?.id
  const railOutputId = blockNode.data.outputHandles[0]?.id
  const bindableInputIds = new Set(blockNode.data.inputHandles.slice(1).map((h) => h.id))

  const connectedVariables: LadderBlockConnectedVariables = []
  for (const { pin, variable } of pins) {
    const variantVar = blockVariant.variables.find((v) => v.name === pin)
    if (!variantVar) {
      errors.push(`Element ${elementNumber}: pin "${pin}" does not exist on block type "${blockTypeName}"`)
      continue
    }
    if (variantVar.class === 'inOut') {
      errors.push(`Element ${elementNumber}: pin "${pin}" is inOut — not supported yet`)
      continue
    }
    if (pin === railInputId || pin === railOutputId) {
      errors.push(`Element ${elementNumber}: pin "${pin}" is the block's rail connector and cannot be bound directly`)
      continue
    }
    const type = bindableInputIds.has(pin) ? 'input' : 'output'
    const resolved = findVariable(variables, variable)
    if (resolved) {
      connectedVariables.push({ handleId: pin, type, variable: resolved })
      continue
    }
    const literalTypes = getLiteralType(variable)
    if (!literalTypes) {
      errors.push(`Element ${elementNumber}: variable "${variable}" not found for pin "${pin}"`)
      continue
    }
    if (variable.startsWith("'") && !IEC_STRING_LITERAL.test(variable)) {
      errors.push(
        `Element ${elementNumber}: "${variable}" is not a valid string literal for pin "${pin}" — escape a quote inside it as $'`,
      )
      continue
    }
    if (type === 'output') {
      errors.push(
        `Element ${elementNumber}: pin "${pin}" is an output and cannot be bound to the literal "${variable}"`,
      )
      continue
    }
    const pinType = variantVar.type.value.toUpperCase()
    if (!literalTypes.some((literalType) => validateVariableType(literalType, pinType).isValid)) {
      errors.push(`Element ${elementNumber}: literal "${variable}" is not compatible with pin "${pin}" (${pinType})`)
      continue
    }
    // Same shape the UI stores for a literal typed into a pin (variable.tsx).
    connectedVariables.push({ handleId: pin, type, variable: { name: variable } })
  }
  return connectedVariables
}

/**
 * Build a full rung from a logical element spec — the AI tool-call path's equivalent of a
 * user dragging elements onto the canvas. Mirrors `duplicateLadderRung` (the existing
 * worked example of rebuilding a rung programmatically): seed the rails, build each element
 * with `nodesBuilder`, wire it in with `connectNodes`, then run the real layout solver once.
 *
 * Returns `errors` rather than a partial rung when anything can't be resolved — the caller
 * (the AI tool executor) is expected to validate inputs up front for richer messages; this
 * is the last line of defense so a bad spec can never produce a half-built diagram.
 */
export function buildRungFromSpec(
  args: {
    rungId: string
    spec: RungSpec
    /** POU interface + globals — used to resolve every `variable`/`instanceName`/pin binding by name. */
    variables: PLCVariable[]
    resolveBlock: (blockType: string) => BlockVariant | undefined
    defaultBounds?: [number, number]
  },
  labelSource: LadderLabelSource = EMPTY_LABEL_SOURCE,
): { ok: true; rung: RungLadderState } | { ok: false; errors: string[] } {
  const { rungId, spec, variables, resolveBlock, defaultBounds = DEFAULT_BOUNDS } = args
  const errors: string[] = []

  const { leftRail, rightRail } = buildRailNodes(rungId, defaultBounds)

  const nodes: Node[] = [{ ...leftRail, selected: false }]
  const edges: Edge[] = []
  let previousNode: Node = leftRail
  let previousHandle = leftRail.data.outputConnector?.id
  const connect = (source: Node, sourceHandle: string | undefined, target: Node, targetHandle: string | undefined) => {
    edges.push(buildEdge(source.id, target.id, { sourceHandle, targetHandle }))
  }

  const buildElement = (element: LadderLinearElementSpec, elementNumber: number): Node | undefined => {
    if (element.kind === 'contact' || element.kind === 'coil') {
      const variable = findVariable(variables, element.variable)
      if (!variable) {
        errors.push(`Element ${elementNumber}: variable "${element.variable}" not found`)
        return undefined
      }
      const id = newGraphicalEditorNodeID(element.kind.toUpperCase())
      const built =
        element.kind === 'contact'
          ? nodesBuilder.contact({
              id,
              posX: 0,
              posY: 0,
              handleX: 0,
              handleY: 0,
              variant: element.variant ?? 'default',
            })
          : nodesBuilder.coil({ id, posX: 0, posY: 0, handleX: 0, handleY: 0, variant: element.variant ?? 'default' })
      return { ...built, selected: false, data: { ...built.data, variable } }
    }

    const blockVariant = resolveBlock(element.blockType)
    if (!blockVariant) {
      errors.push(`Element ${elementNumber}: block type "${element.blockType}" not found`)
      return undefined
    }

    let instanceVariable: PLCVariable | undefined
    if (blockVariant.type === 'function-block') {
      if (!element.instanceName) {
        errors.push(
          `Element ${elementNumber}: block type "${element.blockType}" is a function block and requires "instanceName"`,
        )
        return undefined
      }
      instanceVariable = findVariable(variables, element.instanceName)
      if (!instanceVariable) {
        errors.push(`Element ${elementNumber}: instance variable "${element.instanceName}" not found`)
        return undefined
      }
    }

    const built = nodesBuilder.block({
      id: newGraphicalEditorNodeID('BLOCK'),
      posX: 0,
      posY: 0,
      handleX: 0,
      handleY: 0,
      variant: blockVariant,
      executionControl: false,
    })
    const connectedVariables = resolvePinBindings(
      built,
      blockVariant,
      element.pins,
      variables,
      element.blockType,
      elementNumber,
      errors,
    )
    return {
      ...built,
      selected: false,
      data: { ...built.data, variable: instanceVariable ?? built.data.variable, connectedVariables },
    }
  }

  spec.elements.forEach((element, index) => {
    const elementNumber = index + 1
    if (element.kind !== 'parallel') {
      const node = buildElement(element, elementNumber)
      if (node) {
        nodes.push(node)
        connect(previousNode, previousHandle, node, (node.data as BasicNodeData).inputConnector?.id)
        previousNode = node
        previousHandle = (node.data as BasicNodeData).outputConnector?.id
      }
      return
    }

    if (
      !Array.isArray(element.branches) ||
      element.branches.length !== 2 ||
      element.branches.some((branch) => !Array.isArray(branch) || branch.length === 0)
    ) {
      errors.push(`Element ${elementNumber}: parallel requires exactly two non-empty branches`)
      return
    }

    const open = nodesBuilder.parallel({
      id: newGraphicalEditorNodeID('PARALLEL_OPEN'), type: 'open', posX: 0, posY: 0, handleX: 0, handleY: 0,
    })
    const close = nodesBuilder.parallel({
      id: newGraphicalEditorNodeID('PARALLEL_CLOSE'), type: 'close', posX: 0, posY: 0, handleX: 0, handleY: 0,
    })
    open.data.parallelCloseReference = close.id
    close.data.parallelOpenReference = open.id
    nodes.push(open)
    connect(previousNode, previousHandle, open, open.data.inputConnector?.id)

    element.branches.forEach((branch, branchIndex) => {
      let branchPrevious: Node = open
      let branchHandle = branchIndex === 0 ? open.data.outputConnector?.id : open.data.parallelOutputConnector?.id
      const closeHandle = branchIndex === 0 ? close.data.inputConnector?.id : close.data.parallelInputConnector?.id
      branch.forEach((branchElement, branchIndexInPath) => {
        const node = buildElement(branchElement, elementNumber + branchIndexInPath + 1)
        if (!node) return
        nodes.push(node)
        connect(branchPrevious, branchHandle, node, (node.data as BasicNodeData).inputConnector?.id)
        branchPrevious = node
        branchHandle = (node.data as BasicNodeData).outputConnector?.id
      })
      connect(branchPrevious, branchHandle, close, closeHandle)
    })

    nodes.push(close)
    previousNode = close
    previousHandle = close.data.outputConnector?.id
  })

  nodes.push({ ...rightRail, selected: false })
  connect(previousNode, previousHandle, rightRail, rightRail.data.inputConnector?.id)

  if (errors.length > 0) return { ok: false, errors }

  const preLayoutRung: RungLadderState = {
    id: rungId,
    comment: spec.comment ?? '',
    defaultBounds,
    reactFlowViewport: defaultBounds,
    selectedNodes: [],
    nodes,
    edges,
  }
  const laidOut = relayoutRung(preLayoutRung, labelSource)

  const rung: RungLadderState = {
    ...laidOut,
    nodes: laidOut.nodes.map((node) => ({ ...node, selected: false })),
  }

  return { ok: true, rung }
}

const SPEC_NODE_TYPES = new Set(['contact', 'coil', 'block', 'parallel'])

/**
 * Walk a rung's main serial spine (left rail to right rail, following each node's
 * `outputConnector`) and produce the logical spec `buildRungFromSpec` accepts — the
 * read half of read-modify-write. Deliberately NOT `describeRung` (graphical-context.ts),
 * which groups all contacts/coils/blocks together and loses interleaving.
 *
 * A parallel branch stops the walk (`truncated: true`) rather than misreporting a partial
 * chain as the whole rung — full parallel read-back is Phase 2. Handle branches and any
 * other element left off the spine also mark the spec `truncated`.
 */
export function rungToSpec(rung: RungLadderState): RungSpec {
  const elements: LadderElementSpec[] = []

  const leftRail = rung.nodes.find((node) => node.id.startsWith('left-rail'))
  if (!leftRail) return { comment: rung.comment, elements }

  let currentId: string | undefined = leftRail.id
  let currentOutputHandle: string | undefined = (leftRail.data as BasicNodeData).outputConnector?.id
  let truncated = false
  const visited = new Set<string>()

  while (currentId) {
    const edge = rung.edges.find((e) => e.source === currentId && e.sourceHandle === currentOutputHandle)
    if (!edge) break

    const node = rung.nodes.find((n) => n.id === edge.target)
    if (!node || node.id.startsWith('right-rail')) break

    if (node.type === 'parallel') {
      const open = node as Node<ParallelNode['data']>
      const close = rung.nodes.find((candidate) => candidate.id === open.data.parallelCloseReference) as
        | Node<ParallelNode['data']>
        | undefined
      if (open.data.type !== 'open' || !close || close.data.type !== 'close') {
        truncated = true
        break
      }

      const readBranch = (sourceHandle: string | undefined, targetHandle: string | undefined) => {
        const branch: LadderLinearElementSpec[] = []
        const branchNodeIds: string[] = []
        let sourceId = open.id
        let handle = sourceHandle
        while (true) {
          const branchEdge = rung.edges.find((candidate) => candidate.source === sourceId && candidate.sourceHandle === handle)
          if (!branchEdge) return undefined
          if (branchEdge.target === close.id) {
            return branchEdge.targetHandle === targetHandle ? { branch, nodeIds: branchNodeIds } : undefined
          }
          const branchNode = rung.nodes.find((candidate) => candidate.id === branchEdge.target)
          if (!branchNode || branchNode.type === 'parallel') return undefined
          const branchElement = nodeToLinearElement(branchNode)
          if (!branchElement) return undefined
          branch.push(branchElement)
          branchNodeIds.push(branchNode.id)
          sourceId = branchNode.id
          handle = (branchNode.data as BasicNodeData).outputConnector?.id
        }
      }

      const mainBranch = readBranch(open.data.outputConnector?.id, close.data.inputConnector?.id)
      const alternateBranch = readBranch(open.data.parallelOutputConnector?.id, close.data.parallelInputConnector?.id)
      if (!mainBranch?.branch.length || !alternateBranch?.branch.length) {
        truncated = true
        break
      }
      visited.add(open.id)
      visited.add(close.id)
      mainBranch.nodeIds.forEach((id) => visited.add(id))
      alternateBranch.nodeIds.forEach((id) => visited.add(id))
      elements.push({ kind: 'parallel', branches: [mainBranch.branch, alternateBranch.branch] })
      currentId = close.id
      currentOutputHandle = close.data.outputConnector?.id
      continue
    }

    const element = nodeToLinearElement(node)
    if (!element) {
      truncated = true
      break
    }
    elements.push(element)

    visited.add(node.id)
    currentId = node.id
    currentOutputHandle = (node.data as BasicNodeData).outputConnector?.id
  }

  const offSpine = rung.nodes.some(
    (node) => node.data.branchContext !== undefined || (SPEC_NODE_TYPES.has(node.type ?? '') && !visited.has(node.id)),
  )
  if (offSpine) truncated = true

  return { comment: rung.comment, elements, ...(truncated ? { truncated: true as const } : {}) }
}

function nodeToLinearElement(node: Node): LadderLinearElementSpec | undefined {
  if (node.type === 'contact') {
    const data = node.data as BasicNodeData & { variant?: LadderContactVariant }
    return { kind: 'contact', variable: data.variable.name, variant: data.variant ?? 'default' }
  }
  if (node.type === 'coil') {
    const data = node.data as BasicNodeData & { variant?: LadderCoilVariant }
    return { kind: 'coil', variable: data.variable.name, variant: data.variant ?? 'default' }
  }
  if (node.type === 'block') {
    const data = node.data as BlockNodeData<BlockVariant>
    const pins: BlockPinBinding[] = (data.connectedVariables ?? []).flatMap((cv) =>
      cv.variable?.name ? [{ pin: cv.handleId, variable: cv.variable.name }] : [],
    )
    return {
      kind: 'block',
      blockType: data.variant.name,
      ...(data.variable?.name ? { instanceName: data.variable.name } : {}),
      ...(pins.length > 0 ? { pins } : {}),
    }
  }
  return undefined
}
