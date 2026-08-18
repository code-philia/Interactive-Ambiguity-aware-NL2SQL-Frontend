import type {
  IntentionTreeEdge,
  IntentionTreeNode,
  IntentionTreeSnapshot,
  ServiceError,
} from './types'

type TurnStatus = 'needs_clarification' | 'ready'

export function normalizeIntentionTree(
  raw: unknown,
  status: TurnStatus,
  currentQuestionId?: string,
): IntentionTreeSnapshot {
  if (!isRecord(raw) || !isInteger(raw.revision) || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) {
    invalid('The response contains an invalid intention tree.')
  }

  const nodes = raw.nodes.map(normalizeNode)
  const edges = raw.edges.map(normalizeEdge)
  const nodeIds = new Set<string>()
  const nodeById = new Map<string, IntentionTreeNode>()
  const questionIds = new Set<string>()

  for (const node of nodes) {
    if (nodeIds.has(node.id)) invalid(`Duplicate intention tree node id: ${node.id}`)
    nodeIds.add(node.id)
    nodeById.set(node.id, node)
    if (node.kind === 'question') {
      if (questionIds.has(node.questionId)) {
        invalid(`Duplicate intention tree question id: ${node.questionId}`)
      }
      questionIds.add(node.questionId)
    }
  }

  for (const node of nodes) {
    if (node.parentId && !nodeIds.has(node.parentId)) {
      invalid(`Unknown intention tree parent: ${node.parentId}`)
    }
    validateParentChain(node, nodeById)
  }

  const edgeIds = new Set<string>()
  for (const edge of edges) {
    if (edgeIds.has(edge.id)) invalid(`Duplicate intention tree edge id: ${edge.id}`)
    edgeIds.add(edge.id)
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      invalid(`Intention tree edge ${edge.id} references an unknown node.`)
    }
  }

  const answeringNodes = nodes.filter(
    (node): node is Extract<IntentionTreeNode, { kind: 'question' }> =>
      node.kind === 'question' && node.state === 'answering',
  )

  if (status === 'needs_clarification') {
    if (answeringNodes.length !== 1 || answeringNodes[0]?.questionId !== currentQuestionId) {
      invalid('The current question does not match the unique answering tree node.')
    }
  } else if (answeringNodes.length > 0) {
    invalid('A ready response cannot contain an answering tree node.')
  }

  return { revision: raw.revision, nodes, edges }
}

function validateParentChain(
  start: IntentionTreeNode,
  nodeById: Map<string, IntentionTreeNode>,
) {
  const visited = new Set<string>()
  let node = start

  while (node.parentId) {
    if (visited.has(node.id)) invalid(`Intention tree parent cycle includes: ${node.id}`)
    visited.add(node.id)
    const parent = nodeById.get(node.parentId)
    if (!parent) invalid(`Unknown intention tree parent: ${node.parentId}`)
    if (parent.kind !== 'intention') {
      invalid(`Intention tree parent must be an intention: ${parent.id}`)
    }
    node = parent
  }

  if (visited.has(node.id)) invalid(`Intention tree parent cycle includes: ${node.id}`)
  if (node.kind !== 'intention') {
    invalid(`Intention tree node does not reach a top-level intention: ${start.id}`)
  }
}

function normalizeNode(raw: unknown): IntentionTreeNode {
  if (!isRecord(raw) || !isString(raw.id) || !isString(raw.kind) || !isFiniteNumber(raw.order)) {
    invalid('The response contains an invalid intention tree node.')
  }

  if (raw.kind === 'intention' && isString(raw.label)) {
    return {
      id: raw.id,
      kind: 'intention',
      ...(isString(raw.parentId) ? { parentId: raw.parentId } : {}),
      label: raw.label,
      order: raw.order,
    }
  }

  if (
    raw.kind === 'question' &&
    isString(raw.parentId) &&
    isString(raw.questionId) &&
    isString(raw.prompt) &&
    (raw.state === 'answering' || raw.state === 'answered')
  ) {
    return {
      id: raw.id,
      kind: 'question',
      parentId: raw.parentId,
      questionId: raw.questionId,
      prompt: raw.prompt,
      state: raw.state,
      order: raw.order,
      ...(isString(raw.sqlSnippet) ? { sqlSnippet: raw.sqlSnippet } : {}),
    }
  }

  invalid(`Unknown intention tree node kind: ${String(raw.kind)}`)
}

function normalizeEdge(raw: unknown): IntentionTreeEdge {
  if (
    !isRecord(raw) ||
    !isString(raw.id) ||
    !isString(raw.source) ||
    !isString(raw.target) ||
    !isFiniteNumber(raw.order)
  ) {
    invalid('The response contains an invalid intention tree edge.')
  }
  return { id: raw.id, source: raw.source, target: raw.target, order: raw.order }
}

function invalid(message: string): never {
  throw {
    code: 'VALIDATION_ERROR',
    message,
    retryable: true,
  } satisfies ServiceError
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}
