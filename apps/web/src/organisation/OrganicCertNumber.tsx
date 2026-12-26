/**
 * The farm's organic certification number as the organic inspection reads it on the harvest plan,
 * the harvest record and the monthly statement (US-MD-05). Shows nothing until the administrator
 * has entered a number, so a document never carries an empty label. Written "Økologinummer 12345",
 * as in the style guide's PageHeader.
 */
export function OrganicCertNumber({ number, className }: { number?: string; className?: string }) {
  if (!number) return null
  return <p className={className ?? 'cert-number'}>Økologinummer {number}</p>
}
