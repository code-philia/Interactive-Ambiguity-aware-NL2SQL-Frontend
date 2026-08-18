import type {
  IntentionTreeNode,
  IntentionTreeSnapshot,
} from '../../services/nl2sql/types'

export interface IndentedTreeItem {
  node: IntentionTreeNode
  depth: number
  active: boolean
  children: IndentedTreeItem[]
}

export interface IndentedTreeModel {
  activeQuestionNodeId?: string
  activePathIds: Set<string>
  items: IndentedTreeItem[]
}

export function buildIndentedTree(
  snapshot: IntentionTreeSnapshot,
  currentQuestionId?: string,
): IndentedTreeModel {
  const nodeById = new Map<string, IntentionTreeNode>()
  const snapshotIndex = new Map<string, number>()
  const questionNodeByQuestionId = new Map<string, Extract<IntentionTreeNode, { kind: 'question' }>>()

  snapshot.nodes.forEach((node, index) => {
    if (nodeById.has(node.id)) throw new Error(`Duplicate tree node id: ${node.id}`)
    nodeById.set(node.id, node)
    snapshotIndex.set(node.id, index)

    if (node.kind === 'question') {
      if (questionNodeByQuestionId.has(node.questionId)) {
        throw new Error(`Duplicate question id: ${node.questionId}`)
      }
      questionNodeByQuestionId.set(node.questionId, node)
    }
  })

  snapshot.nodes.forEach((node) => validateParentChain(node, nodeById))

  const answeringNodes = snapshot.nodes.filter(
    (node): node is Extract<IntentionTreeNode, { kind: 'question' }> =>
      node.kind === 'question' && node.state === 'answering',
  )
  let activeQuestion: Extract<IntentionTreeNode, { kind: 'question' }> | undefined

  if (currentQuestionId) {
    activeQuestion = questionNodeByQuestionId.get(currentQuestionId)
    if (!activeQuestion || activeQuestion.state !== 'answering') {
      throw new Error(`Current question is not the answering tree node: ${currentQuestionId}`)
    }
    if (answeringNodes.length !== 1 || answeringNodes[0]?.id !== activeQuestion.id) {
      throw new Error('The tree must contain exactly one answering question')
    }
  } else if (answeringNodes.length > 0) {
    throw new Error('An answering tree node requires a current question')
  }

  const activePathIds = activeQuestion
    ? buildActivePath(activeQuestion, nodeById)
    : new Set<string>()
  const childrenByParent = new Map<string | undefined, IntentionTreeNode[]>()

  snapshot.nodes.forEach((node) => {
    const siblings = childrenByParent.get(node.parentId) ?? []
    siblings.push(node)
    childrenByParent.set(node.parentId, siblings)
  })

  function buildItems(parentId: string | undefined, depth: number): IndentedTreeItem[] {
    return [...(childrenByParent.get(parentId) ?? [])]
      .sort((left, right) => {
        const leftActive = activePathIds.has(left.id)
        const rightActive = activePathIds.has(right.id)
        if (leftActive !== rightActive) return leftActive ? -1 : 1
        return left.order - right.order
          || (snapshotIndex.get(left.id) ?? 0) - (snapshotIndex.get(right.id) ?? 0)
      })
      .map((node) => ({
        node,
        depth,
        active: activePathIds.has(node.id),
        children: buildItems(node.id, depth + 1),
      }))
  }

  return {
    activeQuestionNodeId: activeQuestion?.id,
    activePathIds,
    items: buildItems(undefined, 1),
  }
}

function validateParentChain(
  start: IntentionTreeNode,
  nodeById: Map<string, IntentionTreeNode>,
) {
  const visited = new Set<string>()
  let node: IntentionTreeNode = start

  while (node.parentId) {
    if (visited.has(node.id)) throw new Error(`Parent cycle includes node: ${node.id}`)
    visited.add(node.id)
    const parent = nodeById.get(node.parentId)
    if (!parent) throw new Error(`Missing parent for node: ${node.id}`)
    if (parent.kind !== 'intention') {
      throw new Error(`Question nodes cannot parent children: ${parent.id}`)
    }
    node = parent
  }

  if (visited.has(node.id)) throw new Error(`Parent cycle includes node: ${node.id}`)
  if (node.kind !== 'intention') {
    throw new Error(`Tree node does not reach a top-level intention: ${start.id}`)
  }
}

function buildActivePath(
  activeQuestion: Extract<IntentionTreeNode, { kind: 'question' }>,
  nodeById: Map<string, IntentionTreeNode>,
) {
  const path: string[] = [activeQuestion.id]
  let node: IntentionTreeNode = activeQuestion

  while (node.parentId) {
    const parent = nodeById.get(node.parentId)
    if (!parent) throw new Error(`Missing parent for active node: ${node.id}`)
    path.push(parent.id)
    node = parent
  }

  return new Set(path.reverse())
}
