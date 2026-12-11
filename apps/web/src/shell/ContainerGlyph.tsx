import type { GlyphProps } from '../ui/Icon'

/**
 * The container drawing from the design system's settings menu. Lucide has no crate, so the design
 * draws its own in the same outline style.
 */
export function ContainerGlyph({ strokeWidth = 1.75, ...props }: GlyphProps) {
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
      <rect x="3" y="5.5" width="18" height="14.5" rx="2" />
      <path d="M3 13.5h18" />
      <path d="M10 9.5h4" strokeWidth={2.25} />
    </svg>
  )
}
