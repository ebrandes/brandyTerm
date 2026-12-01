import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { SpawnOptions } from '@anthropic-ai/claude-agent-sdk'

/**
 * Starts Claude Code for the Agent SDK the way the SDK itself does, so that we know the pid
 * (the watcher looks at what the process tree is doing). The SDK only forwards stderr when it
 * spawns by itself, so here that is ours to do.
 */
export function claudeSpawner(onStderr: (data: string) => void) {
  let child: ChildProcessWithoutNullStreams | undefined
  return {
    spawn({ command, args, cwd, env, signal }: SpawnOptions): ChildProcessWithoutNullStreams {
      child = spawn(command, args, { cwd, env, signal, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
      child.stderr.setEncoding('utf8')
      child.stderr.on('data', onStderr)
      return child
    },
    /** undefined before the start and after the exit: a dead pid may be reused */
    pid: (): number | undefined => (child && child.exitCode === null && child.signalCode === null ? child.pid : undefined)
  }
}
