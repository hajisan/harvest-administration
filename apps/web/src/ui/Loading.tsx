interface Props {
  /** What is being fetched: "Henter afgrøderne …". */
  text: string
  /** Placeholder rows in the shape of the list that is coming. */
  rows?: number
}

/** While a list is fetched: a line about what is fetched and grey rows (Loading in the design system). */
export function Loading({ text, rows = 3 }: Props) {
  return (
    <div className="app-loading" aria-busy="true">
      <span className="hv-loading" role="status">
        <span className="hv-spinner" aria-hidden="true" />
        {text}
      </span>
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className="app-skel-row" aria-hidden="true">
          <span className="app-skel-lines">
            <span className="hv-skel app-skel-title" />
            <span className="hv-skel app-skel-sub" />
          </span>
          <span className="hv-skel app-skel-end" />
        </span>
      ))}
    </div>
  )
}
