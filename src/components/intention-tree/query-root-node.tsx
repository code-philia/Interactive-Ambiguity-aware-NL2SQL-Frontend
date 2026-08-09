import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { QueryRootFlowNode } from './tree-layout'

export function QueryRootNode({ data }: NodeProps<QueryRootFlowNode>) {
  return (
    <article className="tree-node tree-query-root-node">
      <span>Original query</span>
      <strong>{data.query}</strong>
      <Handle className="tree-hierarchy-handle" type="source" position={Position.Right} />
    </article>
  )
}
