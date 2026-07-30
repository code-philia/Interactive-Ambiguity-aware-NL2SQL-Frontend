import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

export function Skeleton(props: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cn('skeleton', props.className)} />
}
