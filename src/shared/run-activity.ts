/** The tool call a running thread has open right now (what the panel and the card show). */
export interface RunTool {
  id?: string
  label: string
  /** ISO time the call started */
  since: string
}
