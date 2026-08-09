export function getHierarchyPath({
  sourceX,
  sourceY,
  targetX,
  targetY,
  route,
}: {
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  route: 'first-child' | 'later-child'
}) {
  if (route === 'first-child') return `M ${sourceX} ${sourceY} H ${targetX}`
  const bendX = (sourceX + targetX) / 2
  return `M ${sourceX} ${sourceY} H ${bendX} V ${targetY} H ${targetX}`
}
