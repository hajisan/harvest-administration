import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Icon, type Glyph } from './Icon'

type Variant = 'primary' | 'secondary' | 'danger' | 'danger-fill'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * Primary: at most one per view. Danger: deleting, always with an icon. Danger fill: only to
   * confirm a deletion in a sheet.
   */
  variant?: Variant
  icon?: Glyph
  /** `hv-btn-block`: full width, used on a phone and on the login card. */
  block?: boolean
  /** `hv-btn-lg`: 56 px. */
  large?: boolean
  children: ReactNode
}

const variantClass: Record<Variant, string> = {
  primary: ' hv-btn-primary',
  secondary: '',
  danger: ' hv-btn-danger',
  'danger-fill': ' hv-btn-danger-fill',
}

/** A button whose text says what happens (Button in the design system). */
export function Button({
  variant = 'secondary',
  icon,
  block = false,
  large = false,
  type = 'button',
  className,
  children,
  ...rest
}: Props) {
  const classes = `hv-btn${variantClass[variant]}${block ? ' hv-btn-block' : ''}${large ? ' hv-btn-lg' : ''}${className ? ` ${className}` : ''}`
  return (
    <button type={type} className={classes} {...rest}>
      {icon && <Icon icon={icon} />}
      {children}
    </button>
  )
}
