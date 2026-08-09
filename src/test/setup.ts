import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

class ResizeObserverMock {
  callback: ResizeObserverCallback

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
  }

  observe(target: Element) {
    this.callback(
      [
        {
          target,
          contentRect: {
            x: 0,
            y: 0,
            width: 900,
            height: 600,
            top: 0,
            right: 900,
            bottom: 600,
            left: 0,
            toJSON: () => ({}),
          },
        } as ResizeObserverEntry,
      ],
      this as unknown as ResizeObserver,
    )
  }
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock

Object.defineProperty(window, 'DOMMatrixReadOnly', {
  value: class DOMMatrixReadOnlyMock {
    m22 = 1
  },
})

Object.defineProperties(HTMLElement.prototype, {
  offsetHeight: {
    get() {
      return Number.parseFloat(this.style.height) || 600
    },
  },
  offsetWidth: {
    get() {
      return Number.parseFloat(this.style.width) || 900
    },
  },
})

Object.defineProperty(SVGElement.prototype, 'getBBox', {
  value: () => ({
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    top: 0,
    right: 1,
    bottom: 1,
    left: 0,
    toJSON: () => ({}),
  }),
})

afterEach(() => {
  cleanup()
})
