import { createContext } from 'react'
import type { ApplyItem } from '../../shared/apply-queue.ts'

/** the requests of the apply queue, for the cards deep inside the chat */
export const ApplyItems = createContext<ApplyItem[] | undefined>(undefined)
