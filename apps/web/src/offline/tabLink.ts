const CHANNEL = 'hoest-queue'

/**
 * Tells the app's other tabs on the device that the queue has changed, so their lists follow. A
 * browser without BroadcastChannel still works: each tab reads the queue when it is shown.
 */
export function createTabLink() {
  let channel: BroadcastChannel | null = null
  return {
    announce() {
      channel?.postMessage('changed')
    },
    /** Starts listening. Answers how to stop. */
    listen(onChange: () => void): () => void {
      if (typeof BroadcastChannel === 'undefined') return () => {}
      const opened = new BroadcastChannel(CHANNEL)
      opened.onmessage = onChange
      channel = opened
      return () => {
        opened.close()
        if (channel === opened) channel = null
      }
    },
  }
}
