// What lets the user answer without having followed the thread, kept below the decision itself.
import { shortObjective, shownContext } from '../../../shared/ask-display.ts'

/** what the thread is for and what it was doing; nothing when there is neither */
export function AskFooter({ objective, context }: { objective?: string; context?: string }) {
  const goal = objective && shortObjective(objective)
  const doing = shownContext(context)
  if (!goal && !doing) return null
  return (
    <dl className="ask-ctx">
      {goal && <AskEntry label="Objetivo" text={goal} />}
      {doing && <AskEntry label="O que ela fazia" text={doing} />}
    </dl>
  )
}

function AskEntry({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{text}</dd>
    </div>
  )
}
