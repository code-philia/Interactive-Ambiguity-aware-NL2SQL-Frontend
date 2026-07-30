import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('disables submit for an empty query and completes the multi-turn mock flow', async () => {
    const user = userEvent.setup()
    render(<App />)

    const submit = screen.getByRole('button', { name: /analyze query/i })
    expect(submit).toBeDisabled()

    await user.type(
      screen.getByLabelText(/natural language query/i),
      'Show revenue by region',
    )
    await user.click(submit)

    expect(await screen.findByText(/which revenue metric/i)).toBeInTheDocument()
    await user.click(screen.getByLabelText(/gross revenue/i))
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    expect(await screen.findByText(/which reporting period/i)).toBeInTheDocument()
    await user.type(screen.getByLabelText(/your clarification/i), '2025 Q4')
    await user.click(screen.getByRole('button', { name: /submit answer/i }))

    await waitFor(() => {
      expect(screen.getByText(/final sql/i)).toBeInTheDocument()
    })
    expect(screen.getByText(/APAC/i)).toBeInTheDocument()
    expect(screen.getByText(/clarification history/i)).toBeInTheDocument()
  })
})
