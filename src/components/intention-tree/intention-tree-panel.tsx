import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type EdgeTypes,
  type NodeTypes,
} from '@xyflow/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ClarificationRecord } from '../../app/query-reducer'
import type { IntentionTreeSnapshot } from '../../services/nl2sql/types'
import { HierarchyEdge } from './hierarchy-edge'
import { IntentionTreeNodeView } from './intention-tree-node'
import { QueryRootNode } from './query-root-node'
import { QuestionTreeNode } from './question-tree-node'
import { TreeControls } from './tree-controls'
import { layoutIntentionTree, type TreeFlowNode } from './tree-layout'

const nodeTypes = {
  queryRoot: QueryRootNode,
  intention: IntentionTreeNodeView,
  question: QuestionTreeNode,
} satisfies NodeTypes

const edgeTypes = {
  hierarchy: HierarchyEdge,
} satisfies EdgeTypes

export function IntentionTreePanel({
  snapshot,
  history,
  currentQuestionId,
  sessionKey,
  originalQuery,
}: {
  snapshot: IntentionTreeSnapshot
  history: ClarificationRecord[]
  currentQuestionId?: string
  sessionKey: string
  originalQuery: string
}) {
  const [expandedQuestionIds, setExpandedQuestionIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    setExpandedQuestionIds(new Set())
  }, [sessionKey])

  const toggleQuestion = useCallback((questionId: string) => {
    setExpandedQuestionIds((current) => {
      const next = new Set(current)
      if (next.has(questionId)) next.delete(questionId)
      else next.add(questionId)
      return next
    })
  }, [])

  const layout = useMemo(
    () => layoutIntentionTree(
      snapshot,
      history,
      expandedQuestionIds,
      toggleQuestion,
      originalQuery,
    ),
    [expandedQuestionIds, history, originalQuery, snapshot, toggleQuestion],
  )

  return (
    <section className="intention-tree-panel" aria-label="Intention tree answer progress">
      <div className="intention-tree-heading">
        <p className="eyebrow">Answer progress</p>
        <span>Revision {snapshot.revision}</span>
      </div>
      <div className="intention-tree-canvas">
        <ReactFlowProvider>
          <TreeCanvas
            nodes={layout.nodes}
            edges={layout.edges}
            currentQuestionId={currentQuestionId}
          />
        </ReactFlowProvider>
      </div>
    </section>
  )
}

function TreeCanvas({
  nodes,
  edges,
  currentQuestionId,
}: {
  nodes: TreeFlowNode[]
  edges: ReturnType<typeof layoutIntentionTree>['edges']
  currentQuestionId?: string
}) {
  const flow = useReactFlow<TreeFlowNode>()
  const previousQuestionId = useRef<string | undefined>(undefined)
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const locateCurrentQuestion = useCallback(
    (automatic = false) => {
      if (!currentQuestionId) return false
      const target = flow.getNodes().find(
        (node) => node.type === 'question' && node.data.node.questionId === currentQuestionId,
      )
      if (!target) return false
      const measured = flow.getInternalNode(target.id)?.measured
      if (!measured?.width || !measured.height) return false
      void flow.fitView({
        nodes: [target],
        padding: 0.5,
        minZoom: 0.85,
        maxZoom: 1.15,
        duration: automatic && !prefersReducedMotion ? 450 : 0,
      })
      return true
    },
    [currentQuestionId, flow, prefersReducedMotion],
  )

  useEffect(() => {
    if (
      !currentQuestionId ||
      previousQuestionId.current === currentQuestionId
    ) return
    let frame = 0
    let attempts = 0
    const locateWhenMeasured = () => {
      attempts += 1
      if (locateCurrentQuestion(true)) {
        previousQuestionId.current = currentQuestionId
      } else if (attempts < 60) {
        frame = window.requestAnimationFrame(locateWhenMeasured)
      }
    }
    frame = window.requestAnimationFrame(locateWhenMeasured)
    return () => window.cancelAnimationFrame(frame)
  }, [currentQuestionId, locateCurrentQuestion])

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      edgeTypes={edgeTypes}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      edgesFocusable={false}
      panOnDrag
      zoomOnScroll
      zoomOnPinch
      preventScrolling
      minZoom={0.2}
      maxZoom={1.5}
      fitViewOptions={{ padding: 0.2 }}
      ariaLabelConfig={{
        'controls.zoomIn.ariaLabel': 'Zoom in',
        'controls.zoomOut.ariaLabel': 'Zoom out',
        'controls.fitView.ariaLabel': 'Fit tree',
      }}
      proOptions={{ hideAttribution: true }}
    >
      <Background variant={BackgroundVariant.Lines} gap={22} size={1} />
      <TreeControls
        canLocate={Boolean(currentQuestionId)}
        onFit={() => {
          void flow.fitView({
            padding: 0.2,
            duration: prefersReducedMotion ? 0 : 200,
          })
        }}
        onLocate={() => locateCurrentQuestion(false)}
        onZoomIn={() => {
          void flow.zoomIn({ duration: prefersReducedMotion ? 0 : 200 })
        }}
        onZoomOut={() => {
          void flow.zoomOut({ duration: prefersReducedMotion ? 0 : 200 })
        }}
      />
    </ReactFlow>
  )
}
