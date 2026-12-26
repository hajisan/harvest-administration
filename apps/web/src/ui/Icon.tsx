import type { ComponentType } from 'react'

/** The props an icon is drawn with. Lucide's icons take them, and so do the app's own glyphs. */
export interface GlyphProps {
  className?: string
  strokeWidth?: number
  'aria-hidden'?: 'true'
  focusable?: 'false'
}

export type Glyph = ComponentType<GlyphProps>

interface Props {
  icon: Glyph
}

/**
 * An icon as the design system draws it: Lucide outline, 1.75 stroke, `icon-md` and the text colour.
 * Icons are decorative and always stand next to text, or in a button with its own label.
 */
export function Icon({ icon: Drawn }: Props) {
  return <Drawn className="hv-icon" strokeWidth={1.75} aria-hidden="true" focusable="false" />
}
