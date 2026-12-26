import type { ButtonHTMLAttributes, Ref } from 'react'
import { Icon, type Glyph } from './Icon'

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: Glyph
  /** Required: the button has no text, so the label is all a screen reader says. */
  'aria-label': string
  /** Without border, as in the top bar and in page headers. */
  quiet?: boolean
  ref?: Ref<HTMLButtonElement>
}

/** A 48 px button with only an icon, for well-known actions (IconButton in the design system). */
export function IconButton({ icon, quiet = false, type = 'button', className, ...rest }: Props) {
  const classes = `hv-icon-btn${quiet ? ' hv-icon-btn-quiet' : ''}${className ? ` ${className}` : ''}`
  return (
    <button type={type} className={classes} {...rest}>
      <Icon icon={icon} />
    </button>
  )
}
