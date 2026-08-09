import { BaseEdge, type EdgeProps } from '@xyflow/react'
import { getHierarchyPath } from './hierarchy-edge-path'
import type { HierarchyFlowEdge } from './tree-layout'

export function HierarchyEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
}: EdgeProps<HierarchyFlowEdge>) {
  const path = getHierarchyPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    route: data?.route ?? 'later-child',
  })

  return <BaseEdge path={path} className="tree-hierarchy-edge" />
}
