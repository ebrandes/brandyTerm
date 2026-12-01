/**
 * Reads the output of `claude setup-token`. On Windows the pty (ConPTY) re-encodes it:
 * line changes arrive as cursor positioning and spaces as cursor-forward. Deleting those
 * sequences glues the token to the text of the next line, so they become real separators.
 */

/** whatever moves the cursor elsewhere or erases (all but cursor forward): text on both sides is not one word */
// eslint-disable-next-line no-control-regex
const MOVE = /\x1b\[[0-9;]*[ABDEFGHJKSTXadef`]|\x1b[78DEM]/g
/** cursor forward: how a run of spaces arrives */
// eslint-disable-next-line no-control-regex
const FORWARD = /\x1b\[[0-9]*C/g
/** everything else (colors, erase, window title, hyperlinks) takes no room on screen */
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g
/** target of a terminal hyperlink (OSC 8), complete only once its terminator arrived */
// eslint-disable-next-line no-control-regex
const HYPERLINK = /\x1b\]8;[^;\x07\x1b]*;(https:\/\/[^\x07\x1b]*\/oauth\/authorize[^\x07\x1b]*)(?:\x07|\x1b\\)/g
/** a link or a token counts only once something follows it: a chunk may end in the middle */
// eslint-disable-next-line no-control-regex
const PLAIN_LINK = /https:\/\/[^\s\x1b\x07]*\/oauth\/authorize\?[^\s\x1b\x07]+(?=\s)/g
// a real one has about 100 characters: a much shorter match is a piece of one, not worth saving
// it ends at a space, or where the next sentence arrives with a stray character in the place of every space
const TOKEN = /sk-ant-oat\d+-[A-Za-z0-9_-]{80,}?(?=\s|[^\s]Store[^\s]this[^\s]token)/
const ERROR = /(?:OAuth error|API Error|Login failed):[^\r\n]*(?=[\r\n])/g

export interface LoginScan {
  /** sign-in page to open in any browser (it ends showing a code to paste back) */
  url?: string
  token?: string
  /** what the CLI itself said went wrong, while it is still the latest thing on screen */
  error?: string
}

export function cleanPty(text: string): string {
  return text.replace(MOVE, '\n').replace(FORWARD, ' ').replace(ANSI, '')
}

/** `raw` is the pty output as received: sequences cut between chunks only parse when joined */
export function scanLogin(raw: string): LoginScan {
  const text = cleanPty(raw)
  const links = [...text.matchAll(PLAIN_LINK)]
  const url = [...raw.matchAll(HYPERLINK)].at(-1)?.[1] ?? links.at(-1)?.[0]
  const failure = [...text.matchAll(ERROR)].at(-1)
  // a retry prints the link again: the error before it is old news
  const current = failure && failure.index > text.lastIndexOf('/oauth/authorize')
  return {
    url,
    token: TOKEN.exec(text)?.[0],
    error: current ? failure[0].trim() : undefined
  }
}

/** what to type into the CLI for a code copied from the sign-in page */
export function loginCodeInput(code: string): string {
  const clean = code.trim()
  // a control character would act on the terminal (Enter, Ctrl+C) instead of being typed
  // eslint-disable-next-line no-control-regex
  if (!clean || /[\x00-\x1f\x7f]/.test(clean)) throw new Error('Cole o código inteiro, em uma linha só.')
  return clean + '\r'
}

/** Tells a login attempt apart from the ones that replaced or cancelled it. */
export class LoginAttempts {
  private last = 0

  /** a new attempt: every earlier one stops counting */
  begin(): number {
    return ++this.last
  }

  isCurrent(id: number): boolean {
    return id === this.last
  }
}
