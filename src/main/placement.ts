// Where the widget goes on screen. Kept free of electron imports so it can be
// unit-tested directly.

export interface Rect { x: number; y: number; width: number; height: number }

/** Top-left corner for the widget at a new size. `home` is where the user left it, at
 *  the size it had then. It stays there while it fits and slides back in only as far as
 *  it must, returning once it shrinks again. Someone who parked it over the taskbar or
 *  partly off the edge meant to, so that much overhang is kept. */
export function placeWidget(home: Rect, width: number, height: number, area: Rect): { x: number; y: number } {
  return {
    x: slide(home.x, home.width, width, area.x, area.x + area.width),
    y: slide(home.y, home.height, height, area.y, area.y + area.height)
  }
}

function slide(at: number, was: number, length: number, low: number, high: number): number {
  const end = Math.max(high, at + was)
  return Math.max(Math.min(low, at), Math.min(at, end - length))
}

const BAR = 22 // height of the title bar, the part that can be dragged
const GRIP = 40

/** Whether a saved spot can still be reached, that is, a screen shows enough of its
 *  title bar to grab. It may not: a monitor was unplugged, or the resolution changed. */
export function isReachable(home: Rect, screens: Rect[]): boolean {
  return screens.some((s) => {
    const wide = Math.min(home.x + home.width, s.x + s.width) - Math.max(home.x, s.x)
    const tall = Math.min(home.y + BAR, s.y + s.height) - Math.max(home.y, s.y)
    return wide >= GRIP && tall >= BAR / 2
  })
}
