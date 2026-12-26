import { useState, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DraftsContext, type Drafts, type WeighingDraft } from './DraftsContext'

/** Keeps typed weighings above the pages and the login, one set per user of the device. */
export function DraftsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [ofUsers] = useState(() => new Map<string, Drafts>())
  const userId = user?.id ?? ''
  let drafts = ofUsers.get(userId)
  if (!drafts) {
    drafts = createDrafts()
    ofUsers.set(userId, drafts)
  }
  return <DraftsContext value={drafts}>{children}</DraftsContext>
}

function createDrafts(): Drafts {
  const kept = new Map<string, WeighingDraft>()
  return {
    get: (on) => kept.get(on),
    set(on, draft) {
      if (draft) kept.set(on, draft)
      else kept.delete(on)
    },
    move(from, to) {
      const draft = kept.get(from)
      if (!draft) return
      kept.delete(from)
      kept.set(to, draft)
    },
  }
}
