// The engine behind a coordinator turn; apart from coordinator-turn.ts so that one stays testable without it.
import type { Engine } from './engine.ts'
import type { TurnHost } from './coordinator-turn.ts'
import { remember } from './coordinator-memory.ts'
import { routeThreadTasks } from './route-tasks.ts'

export function turnHost(engine: Engine): TurnHost {
  return {
    msg: (author, text, extra) => engine.msg(author, text, extra),
    askCoordinator: (p, prompt, pick) => engine.askCoordinator(p, prompt, undefined, pick),
    sendToThread: (p, id, text, files = []) => engine.sendToThread(p, id, text, files),
    askThread: (p, t, question) => engine.reporter.ask(p, t, question),
    createThread: (p, task, requestId, atts) => engine.createThread(p, task, requestId, atts),
    route: (tasks, override, p) => routeThreadTasks(tasks, override, p, engine.installed()),
    pump: (p) => engine.pump(p),
    stopped: (p) => engine.coord.stopped(p.id),
    remember: (p, notes) => remember(engine, p, notes)
  }
}
