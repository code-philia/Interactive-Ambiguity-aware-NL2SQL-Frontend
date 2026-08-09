import { ReactFlowProvider } from '@xyflow/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TreeControls } from './tree-controls'

describe('TreeControls', () => {
  it('invokes each explicit viewport action', async () => {
    const user = userEvent.setup()
    const onFit = vi.fn()
    const onLocate = vi.fn()
    const onZoomIn = vi.fn()
    const onZoomOut = vi.fn()

    render(
      <ReactFlowProvider>
        <TreeControls
          canLocate
          onFit={onFit}
          onLocate={onLocate}
          onZoomIn={onZoomIn}
          onZoomOut={onZoomOut}
        />
      </ReactFlowProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    await user.click(screen.getByRole('button', { name: 'Zoom out' }))
    await user.click(screen.getByRole('button', { name: 'Fit tree' }))
    await user.click(screen.getByRole('button', { name: 'Locate current question' }))

    expect(onZoomIn).toHaveBeenCalledOnce()
    expect(onZoomOut).toHaveBeenCalledOnce()
    expect(onFit).toHaveBeenCalledOnce()
    expect(onLocate).toHaveBeenCalledOnce()
  })

  it('disables locate when no question is current', () => {
    render(
      <ReactFlowProvider>
        <TreeControls
          canLocate={false}
          onFit={vi.fn()}
          onLocate={vi.fn()}
          onZoomIn={vi.fn()}
          onZoomOut={vi.fn()}
        />
      </ReactFlowProvider>,
    )

    expect(screen.getByRole('button', { name: 'Locate current question' })).toBeDisabled()
  })
})
