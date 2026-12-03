// Whether a conversation follows what arrives or stays where the user is reading. No DOM events or
// React here: the caller reports what happened to the box and this decides if the view moves.

/** how far from the end still counts as being at the end */
export const SLACK = 12

export type ScrollBox = { scrollTop: number; readonly scrollHeight: number; readonly clientHeight: number }

export type FollowState = {
  following: boolean
  /** something arrived while the user was reading further up */
  fresh: boolean
}

export const atEnd = (box: ScrollBox): boolean => box.scrollHeight - box.scrollTop - box.clientHeight <= SLACK

export function createFollower() {
  let state: FollowState = { following: true, fresh: false }
  let lastTop = 0
  const listeners = new Set<() => void>()
  const set = (following: boolean, fresh = !following && state.fresh): void => {
    if (following === state.following && fresh === state.fresh) return
    state = { following, fresh }
    listeners.forEach((l) => l())
  }
  const toEnd = (box: ScrollBox): void => {
    box.scrollTop = box.scrollHeight
    lastTop = box.scrollTop
    set(true)
  }
  return {
    state: (): FollowState => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** the user asks for the end: opening a conversation, sending a message, the button */
    toEnd,
    scrolled(box: ScrollBox): void {
      // only moving up leaves the end: content that grew before the event arrived does not
      const up = box.scrollTop < lastTop
      lastTop = box.scrollTop
      if (atEnd(box)) set(true)
      else if (up) set(false)
    },
    /** the content or the box changed size: the only moment the view moves by itself */
    resized(box: ScrollBox): void {
      if (state.following) toEnd(box)
      else if (atEnd(box)) set(true)
    },
    news(): void {
      if (!state.following) set(false, true)
    },
    /** the user is unfolding something: leave its top where it is */
    hold(): void {
      set(false)
    },
    /** after what was unfolded is on screen */
    settle(box: ScrollBox): void {
      set(atEnd(box))
    }
  }
}
