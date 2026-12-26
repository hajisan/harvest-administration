import type { ReactNode } from 'react'
import type { GlyphProps } from '../ui/Icon'
import { containerIconLabels, type ContainerIconKey } from './containerIcons'

/*
 * The container drawings from the design system's ContainerPicker: crate, low crate, bucket, tub
 * and bag, drawn with currentColor in the same outline style as the Lucide icons.
 */

function Drawing({ strokeWidth = 1.75, children, ...props }: GlyphProps & { children: ReactNode }) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

/** Also the settings menu's icon for Beholdere. */
export function CrateGlyph(props: GlyphProps) {
  return (
    <Drawing {...props}>
      <rect x="3" y="5.5" width="18" height="14.5" rx="2" />
      <path d="M3 13.5h18" />
      <path d="M10 9.5h4" strokeWidth={2.25} />
    </Drawing>
  )
}

function LowCrateGlyph(props: GlyphProps) {
  return (
    <Drawing {...props}>
      <rect x="3" y="11" width="18" height="9" rx="2" />
      <path d="M10 15.5h4" strokeWidth={2.25} />
    </Drawing>
  )
}

function BucketGlyph(props: GlyphProps) {
  return (
    <Drawing {...props}>
      <path d="M4.5 9.5h15" />
      <path d="M5.5 9.5l1.3 9.6a1.6 1.6 0 0 0 1.6 1.4h7.2a1.6 1.6 0 0 0 1.6-1.4l1.3-9.6" />
      <path d="M6 9.5C6 5 18 5 18 9.5" />
    </Drawing>
  )
}

function TubGlyph(props: GlyphProps) {
  return (
    <Drawing {...props}>
      <rect x="3.5" y="5" width="17" height="3.2" rx=".9" />
      <path d="M5 8.2h14l-.8 11.4a1 1 0 0 1-1 .9H6.8a1 1 0 0 1-1-.9Z" />
      <path d="M6.4 13.6h11.2" strokeOpacity={0.45} />
      <path d="M6.6 16.6h10.8" strokeOpacity={0.45} />
    </Drawing>
  )
}

function BagGlyph(props: GlyphProps) {
  return (
    <Drawing {...props}>
      <path d="M5.5 8.5h13l.9 11a1.4 1.4 0 0 1-1.4 1.5H6a1.4 1.4 0 0 1-1.4-1.5Z" />
      <path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" />
    </Drawing>
  )
}

const glyphs: Record<ContainerIconKey, (props: GlyphProps) => ReactNode> = {
  CRATE: CrateGlyph,
  LOW_CRATE: LowCrateGlyph,
  BUCKET: BucketGlyph,
  TUB: TubGlyph,
  BAG: BagGlyph,
}

interface Props {
  icon: ContainerIconKey
}

/** A container's icon with its Danish name for screen readers. */
export function ContainerIcon({ icon }: Props) {
  const Glyph = glyphs[icon]
  return (
    <span className="app-container-icon" role="img" aria-label={containerIconLabels[icon]}>
      <Glyph className="hv-cicon" strokeWidth={1.75} aria-hidden="true" focusable="false" />
    </span>
  )
}

/** Only the drawing, for places where the container's name is written next to it. */
export function ContainerDrawing({ icon }: Props) {
  const Glyph = glyphs[icon]
  return <Glyph className="hv-cicon" strokeWidth={1.75} aria-hidden="true" focusable="false" />
}
