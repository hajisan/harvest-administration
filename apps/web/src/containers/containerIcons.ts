import type { components } from '../api/schema'

export type ContainerIconKey = components['schemas']['ContainerResponse']['icon']

/**
 * The fixed set of container icons, in the order they are offered, with their Danish names. A
 * container with its own name and tare, such as a half crate, uses one of these icons.
 */
export const containerIconLabels: Record<ContainerIconKey, string> = {
  CRATE: 'Kasse',
  LOW_CRATE: 'Lav kasse',
  BUCKET: 'Spand',
  TUB: 'Bøtte',
  BAG: 'Pose',
}

export const containerIconKeys = Object.keys(containerIconLabels) as ContainerIconKey[]
