import { describe, expect, it } from 'vitest'
import { getHierarchyPath } from './hierarchy-edge-path'

describe('getHierarchyPath', () => {
  it('draws the first child as a direct horizontal line', () => {
    expect(
      getHierarchyPath({
        sourceX: 0,
        sourceY: 10,
        targetX: 100,
        targetY: 10,
        route: 'first-child',
      }),
    ).toBe('M 0 10 H 100')
  })

  it('draws later children with only two right-angle turns', () => {
    expect(
      getHierarchyPath({
        sourceX: 0,
        sourceY: 10,
        targetX: 100,
        targetY: 80,
        route: 'later-child',
      }),
    ).toBe('M 0 10 H 50 V 80 H 100')
  })
})
