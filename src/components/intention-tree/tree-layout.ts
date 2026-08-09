import type { Edge, Node } from '@xyflow/react'
import type { ClarificationRecord } from '../../app/query-reducer'
import type {
  IntentionTreeNode,
  IntentionTreeSnapshot,
} from '../../services/nl2sql/types'

export interface IntentionNodeData extends Record<string, unknown> {
  node: Extract<IntentionTreeNode, { kind: 'intention' }>
}

export interface QueryRootNodeData extends Record<string, unknown> {
  query: string
}

export interface HierarchyEdgeData extends Record<string, unknown> {
  route: 'first-child' | 'later-child'
}

export interface QuestionNodeData extends Record<string, unknown> {
  node: Extract<IntentionTreeNode, { kind: 'question' }>
  record?: ClarificationRecord
  expanded: boolean
  onToggle: (questionId: string) => void
}

export type IntentionFlowNode = Node<IntentionNodeData, 'intention'>
export type QuestionFlowNode = Node<QuestionNodeData, 'question'>
export type QueryRootFlowNode = Node<QueryRootNodeData, 'queryRoot'>
export type TreeFlowNode = QueryRootFlowNode | IntentionFlowNode | QuestionFlowNode
export type HierarchyFlowEdge = Edge<HierarchyEdgeData, 'hierarchy'>

const horizontalGap = 340
const queryRootGap = 480
const verticalGap = 210
export const QUERY_ROOT_ID = 'tree-query-root'

export function layoutIntentionTree(
  snapshot: IntentionTreeSnapshot,
  history: ClarificationRecord[],
  expandedQuestionIds: Set<string>,
  onToggle: (questionId: string) => void,
  originalQuery: string,
): { nodes: TreeFlowNode[]; edges: HierarchyFlowEdge[] } {
  const nodeById = new Map(snapshot.nodes.map((node) => [node.id, node]))
  const childrenByParent = new Map<string, IntentionTreeNode[]>()
  const records = new Map(history.map((record) => [record.question.id, record]))

  snapshot.nodes.forEach((node) => {
    if (!node.parentId) return
    const siblings = childrenByParent.get(node.parentId) ?? []
    siblings.push(node)
    childrenByParent.set(node.parentId, siblings)
  })
  childrenByParent.forEach((children) => children.sort(byOrder))

  const positions = new Map<string, { x: number; y: number }>()
  let nextLeaf = 0

  function positionNode(node: IntentionTreeNode, depth: number): number {
    const children = childrenByParent.get(node.id) ?? []
    let y: number
    if (children.length === 0) {
      y = nextLeaf * verticalGap
      nextLeaf += 1
    } else {
      const childYs = children.map((child) => positionNode(child, depth + 1))
      y = childYs[0]!
    }
    positions.set(node.id, {
      x: queryRootGap + (depth - 1) * horizontalGap,
      y,
    })
    return y
  }

  snapshot.nodes
    .filter((node) => node.parentId === undefined)
    .sort(byOrder)
    .forEach((node) => positionNode(node, 1))

  const snapshotNodes = snapshot.nodes.map((node): TreeFlowNode => {
    const common = {
      id: node.id,
      position: positions.get(node.id) ?? { x: 0, y: 0 },
      draggable: false,
      selectable: false,
      deletable: false,
    }
    if (node.kind === 'intention') {
      return { ...common, type: 'intention', data: { node } }
    }
    return {
      ...common,
      type: 'question',
      zIndex: expandedQuestionIds.has(node.questionId) ? 1000 : 0,
      style: {
        pointerEvents: 'all',
        width: expandedQuestionIds.has(node.questionId) ? 380 : 300,
      },
      data: {
        node,
        record: records.get(node.questionId),
        expanded: expandedQuestionIds.has(node.questionId),
        onToggle,
      },
    }
  })

  const topLevelNodes = snapshot.nodes
    .filter((node) => node.parentId === undefined)
    .sort(byOrder)
  const firstTopLevelY = positions.get(topLevelNodes[0]?.id ?? '')?.y
  const lastTopLevelY = positions.get(
    topLevelNodes[topLevelNodes.length - 1]?.id ?? '',
  )?.y
  const queryRootY =
    firstTopLevelY === undefined || lastTopLevelY === undefined
      ? 0
      : (firstTopLevelY + lastTopLevelY) / 2
  const queryRoot: QueryRootFlowNode = {
    id: QUERY_ROOT_ID,
    type: 'queryRoot',
    position: { x: 0, y: queryRootY },
    draggable: false,
    selectable: false,
    deletable: false,
    style: { width: 400 },
    data: { query: originalQuery },
  }

  const rootEdges: HierarchyFlowEdge[] = topLevelNodes.map((node) => ({
    id: `${QUERY_ROOT_ID}-${node.id}`,
    source: QUERY_ROOT_ID,
    target: node.id,
    type: 'hierarchy',
    selectable: false,
    data: {
      route:
        positions.get(node.id)?.y === queryRootY
          ? 'first-child'
          : 'later-child',
    },
  }))

  return {
    nodes: [queryRoot, ...snapshotNodes],
    edges: [
      ...rootEdges,
      ...snapshot.edges
      .filter((edge) => nodeById.has(edge.source) && nodeById.has(edge.target))
      .sort((left, right) => left.order - right.order)
      .map((edge): HierarchyFlowEdge => {
        const siblings = childrenByParent.get(edge.source) ?? []
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          type: 'hierarchy',
          selectable: false,
          data: {
            route: siblings[0]?.id === edge.target ? 'first-child' : 'later-child',
          },
        }
      }),
    ],
  }
}

function byOrder(left: IntentionTreeNode, right: IntentionTreeNode) {
  return left.order - right.order
}
