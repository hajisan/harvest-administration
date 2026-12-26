import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ComponentProps } from 'react'
import { Field } from './Field'
import { IconButton } from './IconButton'

/**
 * A password with an eye inside the field that shows and hides what is typed (US-AU-05 AC5). It
 * starts hidden and is hidden again when its form is submitted, so a password is never left on the
 * screen. `name` and `autoComplete` stay the same while it is shown, because the device's password
 * suggestions go by them.
 */
export function PasswordField(
  props: Omit<ComponentProps<typeof Field>, 'type' | 'action' | 'labelId'>,
) {
  const labelId = useId()
  const [shown, setShown] = useState(false)
  const eye = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const form = eye.current?.form
    const hide = () => setShown(false)
    form?.addEventListener('submit', hide)
    return () => form?.removeEventListener('submit', hide)
  }, [])

  return (
    <Field
      {...props}
      labelId={labelId}
      type={shown ? 'text' : 'password'}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      action={
        <IconButton
          ref={eye}
          icon={shown ? EyeOff : Eye}
          quiet
          aria-label={shown ? 'Skjul adgangskode' : 'Vis adgangskode'}
          aria-describedby={labelId}
          // The field keeps the focus, so the keyboard stays open while the password is checked.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setShown((wasShown) => !wasShown)}
        />
      }
    />
  )
}
