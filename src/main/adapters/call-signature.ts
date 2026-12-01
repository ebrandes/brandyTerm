import { createHash } from 'node:crypto'

/**
 * Identifies a whole tool call (name and every argument): the short label of two edits to a file
 * is the same, the calls are not. A hash, so nothing of the arguments is kept or logged.
 */
export const callSignature = (...parts: unknown[]): string => createHash('sha1').update(JSON.stringify(parts) ?? '').digest('hex')
