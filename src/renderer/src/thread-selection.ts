/**
 * The thread on screen. Only one is remembered, never one per project: reaching a project shows its
 * coordinator, and a thread opens only when something points at it (card, link, board, notification).
 */
export type Opened = { projectId: string; threadId: string } | undefined

/** goes to a project: its coordinator, or the thread asked for */
export const showThread = (projectId: string, threadId?: string): Opened =>
  threadId ? { projectId, threadId } : undefined

export const openedIn = (opened: Opened, projectId: string): string | undefined =>
  opened?.projectId === projectId ? opened.threadId : undefined

/** a thread card: opens its thread, or closes it when it is the one open */
export const toggleThread = (opened: Opened, projectId: string, threadId: string): Opened =>
  showThread(projectId, openedIn(opened, projectId) === threadId ? undefined : threadId)
