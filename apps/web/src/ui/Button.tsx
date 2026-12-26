import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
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
  /**
   * While the save is on its way: the button says «Gemmer …» at once and does nothing when tapped.
   * It stays in place with its colour and keeps the focus, so the answer is met where the user is.
   */
  saving?: boolean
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
  saving = false,
  type = 'button',
  className,
  onClick,
  children,
  ...rest
}: Props) {
  const button = useRef<HTMLButtonElement>(null)
  // What was typed is locked meanwhile, so focus moves here instead of being lost.
  useEffect(() => {
    if (saving) button.current?.focus()
  }, [saving])
  const classes = `hv-btn${variantClass[variant]}${block ? ' hv-btn-block' : ''}${large ? ' hv-btn-lg' : ''}${saving ? ' app-btn-saving' : ''}${className ? ` ${className}` : ''}`
  return (
    <button
      ref={button}
      type={type}
      className={classes}
      aria-busy={saving || undefined}
      aria-disabled={saving || undefined}
      onClick={saving ? (event) => event.preventDefault() : onClick}
      {...rest}
    >
      {saving ? (
        <span className="app-btn-saving-text">
          <span className="hv-spinner" aria-hidden="true" />
          Gemmer …
        </span>
      ) : (
        <>
          {icon && <Icon icon={icon} />}
          {children}
        </>
      )}
    </button>
  )
}
