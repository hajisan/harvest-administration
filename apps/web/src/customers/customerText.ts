/** The letter on the customer's disc (CustomerTag in the design system). */
export function customerLetter(name: string): string {
  return name.trim().charAt(0).toLocaleUpperCase('da')
}
