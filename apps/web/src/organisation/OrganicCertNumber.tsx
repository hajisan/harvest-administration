/**
 * The farm's organic certification number as the organic inspection reads it on the harvest plan,
 * the harvest record and the monthly statement (US-MD-05). Shows nothing until the administrator
 * has entered a number, so a document never carries an empty label.
 */
export function OrganicCertNumber({ number }: { number?: string }) {
  if (!number) return null
  return <p className="cert-number">Økologinummer: {number}</p>
}
