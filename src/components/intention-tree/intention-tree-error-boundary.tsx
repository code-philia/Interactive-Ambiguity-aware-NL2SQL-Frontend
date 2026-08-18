import { Component, Fragment, type ReactNode } from 'react'
import { Button } from '../ui/button'

interface IntentionTreeErrorBoundaryProps {
  children: ReactNode
  fallbackContent?: ReactNode
}

interface IntentionTreeErrorBoundaryState {
  error: Error | null
  retryKey: number
}

export class IntentionTreeErrorBoundary extends Component<
  IntentionTreeErrorBoundaryProps,
  IntentionTreeErrorBoundaryState
> {
  state: IntentionTreeErrorBoundaryState = {
    error: null,
    retryKey: 0,
  }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  private retry = () => {
    this.setState((current) => ({
      error: null,
      retryKey: current.retryKey + 1,
    }))
  }

  render() {
    if (this.state.error) {
      return (
        <section className="intention-tree-panel tree-error" aria-label="Intention tree answer progress">
          <div className="tree-error-content" role="alert">
            <p className="eyebrow">Answer progress</p>
            <h2>Intention tree unavailable</h2>
            <p>The question flow is still available. Retry the tree without resubmitting your answer.</p>
            <Button variant="outline" onClick={this.retry}>
              Retry tree view
            </Button>
          </div>
          {this.props.fallbackContent}
        </section>
      )
    }

    return <Fragment key={this.state.retryKey}>{this.props.children}</Fragment>
  }
}
