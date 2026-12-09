import { containerIconLabels, type ContainerIconKey } from './containerIcons'

interface Props {
  icon: ContainerIconKey
}

/**
 * A container's icon, shown with the container in the harvest plan, today's harvest and weighing.
 *
 * Until the design system brings the real drawings, every key is the same neutral placeholder with
 * the icon's Danish name. Replacing this component is enough to change the icon everywhere.
 */
export function ContainerIcon({ icon }: Props) {
  const label = containerIconLabels[icon]
  return (
    <span className="container-icon" role="img" aria-label={label} data-icon={icon}>
      <span aria-hidden="true">{label}</span>
    </span>
  )
}
