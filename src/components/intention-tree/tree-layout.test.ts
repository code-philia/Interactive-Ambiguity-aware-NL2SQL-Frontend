import { describe, expect, it, vi } from 'vitest'
import type { IntentionTreeSnapshot } from '../../services/nl2sql/types'
import { layoutIntentionTree } from './tree-layout'

const horizontalSnapshot: IntentionTreeSnapshot = {
  revision: 0,
  nodes: [
    {
      id: 'root-one',
      kind: 'intention',
      label: 'Root one',
      order: 1,
    },
    {
      id: 'child-one',
      kind: 'intention',
      parentId: 'root-one',
      label: 'Child one',
      order: 1,
    },
    {
      id: 'question-one',
      kind: 'question',
      parentId: 'child-one',
      questionId: 'question-1',
      prompt: 'Question one?',
      state: 'answering',
      order: 1,
    },
    {
      id: 'child-two',
      kind: 'intention',
      parentId: 'root-one',
      label: 'Child two',
      order: 2,
    },
    {
      id: 'root-two',
      kind: 'intention',
      label: 'Root two',
      order: 2,
    },
  ],
  edges: [
    { id: 'root-child', source: 'root-one', target: 'child-one', order: 1 },
    { id: 'child-question', source: 'child-one', target: 'question-one', order: 2 },
    { id: 'root-child-two', source: 'root-one', target: 'child-two', order: 3 },
  ],
}

const centeredRootsSnapshot: IntentionTreeSnapshot = {
  revision: 0,
  nodes: [
    { id: 'top-one', kind: 'intention', label: 'Top one', order: 1 },
    { id: 'top-two', kind: 'intention', label: 'Top two', order: 2 },
    { id: 'top-three', kind: 'intention', label: 'Top three', order: 3 },
  ],
  edges: [],
}

describe('layoutIntentionTree', () => {
  it('places deeper nodes farther right and sibling roots farther down', () => {
    const { nodes } = layoutIntentionTree(
      horizontalSnapshot,
      [],
      new Set(),
      vi.fn(),
      'pancreas',
    )
    const byId = new Map(nodes.map((node) => [node.id, node]))
    const rootOne = byId.get('root-one')!
    const childOne = byId.get('child-one')!
    const questionOne = byId.get('question-one')!
    const rootTwo = byId.get('root-two')!
    const queryRoot = byId.get('tree-query-root')!

    expect(queryRoot.position.x).toBe(0)
    expect(rootOne.position.x).toBeGreaterThan(queryRoot.position.x)
    expect(childOne.position.x).toBeGreaterThan(rootOne.position.x)
    expect(questionOne.position.x).toBeGreaterThan(childOne.position.x)
    expect(rootTwo.position.y).toBeGreaterThan(rootOne.position.y)
  })

  it('adds the submitted query as the parent of every top-level intention', () => {
    const { nodes, edges } = layoutIntentionTree(
      horizontalSnapshot,
      [],
      new Set(),
      vi.fn(),
      'pancreas',
    )
    const queryRoot = nodes.find((node) => node.type === 'queryRoot')
    const rootEdges = edges.filter((edge) => edge.source === 'tree-query-root')

    expect(queryRoot?.data).toMatchObject({ query: 'pancreas' })
    expect(rootEdges.map((edge) => edge.target)).toEqual(['root-one', 'root-two'])
  })

  it('centers only the query root across the top-level intentions', () => {
    const { nodes } = layoutIntentionTree(
      horizontalSnapshot,
      [],
      new Set(),
      vi.fn(),
      'pancreas',
    )
    const byId = new Map(nodes.map((node) => [node.id, node]))
    const queryRoot = byId.get('tree-query-root')!
    const rootOne = byId.get('root-one')!
    const rootTwo = byId.get('root-two')!
    const childOne = byId.get('child-one')!

    expect(queryRoot.position.y).toBe(210)
    expect(rootOne.position.y).toBe(0)
    expect(rootTwo.position.y).toBe(420)
    expect(rootOne.position.y).toBe(childOne.position.y)
  })

  it('routes synthetic root edges from actual vertical alignment', () => {
    const { edges } = layoutIntentionTree(
      centeredRootsSnapshot,
      [],
      new Set(),
      vi.fn(),
      'pancreas',
    )
    const rootEdges = edges.filter((edge) => edge.source === 'tree-query-root')

    expect(rootEdges.map((edge) => [edge.target, edge.data?.route])).toEqual([
      ['top-one', 'later-child'],
      ['top-two', 'first-child'],
      ['top-three', 'later-child'],
    ])
  })

  it('aligns a parent with its first child and marks only later-child routes', () => {
    const { nodes, edges } = layoutIntentionTree(
      horizontalSnapshot,
      [],
      new Set(),
      vi.fn(),
      'pancreas',
    )
    const byId = new Map(nodes.map((node) => [node.id, node]))

    expect(byId.get('root-one')?.position.y).toBe(byId.get('child-one')?.position.y)
    expect(byId.get('child-two')!.position.y).toBeGreaterThan(
      byId.get('child-one')!.position.y,
    )
    expect(edges.find((edge) => edge.id === 'root-child')?.data).toEqual({
      route: 'first-child',
    })
    expect(edges.find((edge) => edge.id === 'root-child-two')?.data).toEqual({
      route: 'later-child',
    })
  })

  it('raises an expanded question without moving any tree node', () => {
    const collapsed = layoutIntentionTree(
      horizontalSnapshot,
      [],
      new Set(),
      vi.fn(),
      'pancreas',
    )
    const expanded = layoutIntentionTree(
      horizontalSnapshot,
      [],
      new Set(['question-1']),
      vi.fn(),
      'pancreas',
    )
    const collapsedPositions = collapsed.nodes.map(({ id, position }) => ({ id, position }))
    const expandedPositions = expanded.nodes.map(({ id, position }) => ({ id, position }))

    expect(expandedPositions).toEqual(collapsedPositions)
    expect(expanded.nodes.find((node) => node.id === 'question-one')?.zIndex).toBe(1000)
  })
})
