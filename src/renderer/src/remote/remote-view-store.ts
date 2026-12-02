// The one remote viewer of this window.
import { api } from '../api'
import { closeArtifact } from '../artifacts'
import { createRemoteView, type ViewRequest } from './remote-view'

export const remoteView = createRemoteView(api)

/** replaces whatever the artifact viewer was showing */
export function openRemoteFile(req: ViewRequest): void {
  closeArtifact()
  void remoteView.open(req)
}
