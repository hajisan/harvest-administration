interface Props {
  /** The crop: "Grønkål, Red Russian". Shortened with "…" when too long. */
  title: string
  /** One short line of context: "Kål, sæson uge 36–12". */
  context: string
  /** The letter on the disc. */
  letter: string
}

/**
 * The header over the line being worked on in the middle column (LineHeader in the design system):
 * a 48 px disc, the crop's name and one line of context, each on one line, so the content below
 * never moves. On Høstliste and Priser the disc is neutral, never green, so it is not read as a
 * status. The disc is decorative, because the name is in the text.
 */
export function LineHeader({ title, context, letter }: Props) {
  return (
    <div className="hv-linehead">
      <span className="hv-cust-letter app-disc-neutral" aria-hidden="true">
        {letter}
      </span>
      <div>
        <h2 title={title}>{title}</h2>
        <p>{context}</p>
      </div>
    </div>
  )
}
