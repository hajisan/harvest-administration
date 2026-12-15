import { discClass, type TagColour } from '../customers/tagColours'

interface Props {
  /** The crop: "Grønkål, Red Russian". Shortened with "…" when too long. */
  title: string
  /** One short line of context: "Kål, sæson uge 36–12". */
  context: string
  /** The letter on the disc. */
  letter: string
  /** The customer's colour on Vejning and Dagens høst. Without it the disc is neutral. */
  colour?: TagColour
}

/**
 * The header over the line being worked on in the middle column (LineHeader in the design system):
 * a 48 px disc, the crop's name and one line of context, each on one line, so the content below
 * never moves. Where the line is for a customer, the disc has the customer's colour, so the
 * customer can be seen from the scale. On Høstliste and Priser the disc is neutral, never green, so
 * it is not read as a status. The disc is decorative, because the name is in the text.
 */
export function LineHeader({ title, context, letter, colour }: Props) {
  return (
    <div className="hv-linehead">
      <span
        className={`hv-cust-letter ${colour ? discClass(colour) : 'app-disc-neutral'}`}
        aria-hidden="true"
      >
        {letter}
      </span>
      <div>
        <h2 title={title}>{title}</h2>
        <p>{context}</p>
      </div>
    </div>
  )
}
