import { scanLogin, type LoginScan } from './account-login-scan.ts'

interface Events {
  token: (t: string) => void
  progress: (s: LoginScan) => void
  failed: (error?: string) => void
}

/** One sign-in attempt: reads the pty output until the token shows up or the process ends. */
export class LoginReader {
  private raw = ''
  private saved = false

  private on: Events

  constructor(on: Events) {
    this.on = on
  }

  data(chunk: string): void {
    if (this.saved) return
    this.raw = (this.raw + chunk).slice(-32000)
    const scan = scanLogin(this.raw)
    if (scan.token) this.save(scan.token)
    else this.on.progress(scan)
  }

  end(): void {
    if (this.saved) return
    // nothing else is coming: whatever ends the output is complete
    const scan = scanLogin(this.raw + '\n')
    if (scan.token) this.save(scan.token)
    else this.on.failed(scan.error)
  }

  private save(token: string): void {
    this.saved = true
    this.on.token(token)
  }
}
