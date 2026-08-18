import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IntentionTreeErrorBoundary } from './intention-tree-error-boundary'

describe('IntentionTreeErrorBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps a failed tree isolated and retries it in place', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const user = userEvent.setup()
    let shouldThrow = true

    function FlakyTree() {
      if (shouldThrow) throw new Error('layout failed')
      return <p>Recovered tree</p>
    }

    render(
      <IntentionTreeErrorBoundary fallbackContent={<button type="button">Fallback answer</button>}>
        <FlakyTree />
      </IntentionTreeErrorBoundary>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Intention tree unavailable')
    expect(screen.getByRole('button', { name: 'Fallback answer' })).toBeInTheDocument()
    shouldThrow = false
    await user.click(screen.getByRole('button', { name: 'Retry tree view' }))
    expect(screen.getByText('Recovered tree')).toBeInTheDocument()
  })
})
