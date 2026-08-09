import { LocateFixedIcon, MaximizeIcon, MinusIcon, PlusIcon } from 'lucide-react'
import { ControlButton, Controls } from '@xyflow/react'

export function TreeControls({
  canLocate,
  onFit,
  onLocate,
  onZoomIn,
  onZoomOut,
}: {
  canLocate: boolean
  onFit: () => void
  onLocate: () => void
  onZoomIn: () => void
  onZoomOut: () => void
}) {
  return (
    <Controls
      showFitView={false}
      showInteractive={false}
      showZoom={false}
      aria-label="Intention tree controls"
    >
      <ControlButton title="Zoom in" aria-label="Zoom in" onClick={onZoomIn}>
        <PlusIcon aria-hidden="true" />
      </ControlButton>
      <ControlButton title="Zoom out" aria-label="Zoom out" onClick={onZoomOut}>
        <MinusIcon aria-hidden="true" />
      </ControlButton>
      <ControlButton title="Fit tree" aria-label="Fit tree" onClick={onFit}>
        <MaximizeIcon aria-hidden="true" />
      </ControlButton>
      <ControlButton
        title="Locate current question"
        aria-label="Locate current question"
        disabled={!canLocate}
        onClick={onLocate}
      >
        <LocateFixedIcon aria-hidden="true" />
      </ControlButton>
    </Controls>
  )
}
