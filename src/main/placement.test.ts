import { describe, it, expect } from 'vitest'
import { Rect, isReachable, placeWidget } from './placement'

const area: Rect = { x: 0, y: 0, width: 1920, height: 1040 } // 1080 less the taskbar
const spot = (x: number, y: number, width = 254, height = 110): Rect => ({ x, y, width, height })

describe('placeWidget', () => {
  it('stays where the user left it while it fits', () => {
    expect(placeWidget(spot(100, 200), 254, 600, area)).toEqual({ x: 100, y: 200 })
  })

  it('slides up and left only as far as it must', () => {
    expect(placeWidget(spot(1666, 930), 420, 400, area)).toEqual({ x: 1500, y: 640 })
  })

  it('comes back once it is small again', () => {
    const home = spot(1666, 930)
    placeWidget(home, 420, 400, area)
    expect(placeWidget(home, 254, 110, area)).toEqual({ x: 1666, y: 930 })
  })

  it('leaves it over the taskbar if that is where it was put', () => {
    const home = spot(1000, 960) // bottom edge at 1070, 30 px into the taskbar
    expect(placeWidget(home, 254, 110, area)).toEqual({ x: 1000, y: 960 })
    expect(placeWidget(home, 254, 300, area)).toEqual({ x: 1000, y: 770 })
  })

  it('leaves it hanging over the left or top edge', () => {
    expect(placeWidget(spot(-40, -10), 420, 300, area)).toEqual({ x: -40, y: -10 })
  })

  it('keeps the title bar in view when the widget is taller than the screen', () => {
    expect(placeWidget(spot(100, 500), 254, 900, { ...area, height: 700 })).toEqual({ x: 100, y: 0 })
  })

  it('works on a screen to the left of the main one', () => {
    const left: Rect = { x: -1280, y: 0, width: 1280, height: 1024 }
    expect(placeWidget(spot(-260, 900), 300, 300, left)).toEqual({ x: -300, y: 724 })
  })
})

describe('isReachable', () => {
  const main: Rect = { x: 0, y: 0, width: 1920, height: 1080 }
  const second: Rect = { x: 1920, y: 0, width: 1920, height: 1080 }

  it('accepts any spot whose title bar shows on some screen', () => {
    expect(isReachable(spot(2500, 300), [main, second])).toBe(true)
    expect(isReachable(spot(-200, 300), [main])).toBe(true)
  })

  it('rejects a spot on a screen that is gone', () => {
    expect(isReachable(spot(2500, 300), [main])).toBe(false)
  })

  it('rejects a spot with only a sliver, or only the lower part, in view', () => {
    expect(isReachable(spot(1900, 300), [main])).toBe(false)
    expect(isReachable(spot(300, -60), [main])).toBe(false)
  })
})
