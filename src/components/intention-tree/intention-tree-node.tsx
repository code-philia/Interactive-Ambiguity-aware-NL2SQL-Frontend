import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { IntentionFlowNode } from './tree-layout'

export function IntentionTreeNodeView({ data }: NodeProps<IntentionFlowNode>) {
  return (
    <article className="tree-node tree-intention-node">
      <Handle className="tree-hierarchy-handle" type="target" position={Position.Left} />
      <strong>{data.node.label}</strong>
      <Handle className="tree-hierarchy-handle" type="source" position={Position.Right} />
    </article>
  )
}
