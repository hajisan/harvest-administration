import { cropLabel } from '../crops/cropText'
import { amountLabel } from '../orders/orderText'
import { kgLabel } from '../overview/overviewText'
import { weighingsCount } from '../prices/missingPriceText'
import { splitIntoPages, type PrintRow } from '../print/printPages'
import { quantityAndPrice, sourceText } from '../unweighedlines/unweighedLineText'
import { dayInSentence, documentDateLabel } from '../weeks/dateText'
import { parseIsoDay } from '../weeks/weeks'
import type { StatementRow } from './statementRows'
import type { MonthlyStatement } from './statementsApi'
import { amountCell, priceCell } from './statementText'

/** A row on the printed statement: a heading such as «Levering», or a line with its cells. */
export type PrintedRow = PrintRow & { key: string } & (
    | { kind: 'heading'; text: string }
    | {
        kind: 'line'
        text: string
        /** Where and when a line without a weighing was registered (US-MO-04 AC3). */
        source?: string
        weight: string
        price: string
        amount: string
      }
  )

/** Why the printed statement is not a final basis for the invoice. Empty when nothing is missing. */
export function provisionalReasons(statement: MonthlyStatement, fetchedOn: string): string[] {
  const reasons: string[] = []
  // ISO days compare as text. On its last day the month is still running.
  if (fetchedOn <= statement.to) {
    reasons.push(`Måneden er ikke slut. Tallene er fra ${documentDateLabel(fetchedOn)}.`)
  }
  const { missingPriceWeighings, missingPriceGrams } = statement.total
  if (missingPriceWeighings > 0) {
    reasons.push(
      `${weighingsCount(missingPriceWeighings)} (${kgLabel(missingPriceGrams)}) mangler pris og er ikke i beløbet.`,
    )
  }
  return reasons
}

/**
 * The name the statement is saved under as PDF: "Månedsopgørelse Restaurant A 2026-12", with
 * «foreløbig» at the end when the sheet says «Foreløbig opgørelse».
 */
export function statementFileTitle(statement: MonthlyStatement, fetchedOn: string): string {
  const title = `Månedsopgørelse ${statement.customerName} ${statement.month}`
  return provisionalReasons(statement, fetchedOn).length > 0 ? `${title} foreløbig` : title
}

/*
 * Heights on paper in mm, for the sizes in the print rules in index.css. An A4 sheet has 273 mm
 * inside the 12 mm margins. The pages are filled to 240 mm, and the text is counted as wrapping
 * early, because Safari on an iPad or iPhone may print with larger margins and a header and footer.
 */
const SHEET = 240
const TEXT_LINE = 4.2
const SMALL_TEXT_LINE = 3.8
const ROW_PADDING = 2.3
const HEADING = 7.5
const TABLE_HEAD = 6
const TOTAL = 8
const DOCUMENT_HEAD = 26
const TITLE_LINE = 9
const PAGE_LINE = 7
const NOTICE = 11
/** Characters on a line in the first column, and in the title and the page line across the sheet. */
const CHARACTERS = 36
const TITLE_CHARACTERS = 30
const WIDE_CHARACTERS = 75

function textLines(text: string, characters: number): number {
  return Math.max(1, Math.ceil(text.length / characters))
}

function lineHeight(text: string, source?: string): number {
  return (
    textLines(text, CHARACTERS) * TEXT_LINE +
    (source ? textLines(source, CHARACTERS) * SMALL_TEXT_LINE : 0) +
    ROW_PADDING
  )
}

function heading(text: string): PrintedRow {
  return { kind: 'heading', key: text, text, height: HEADING, keepWithNext: true }
}

/** The statement's lines in the order and with the figures they have on the screen (AC2). */
function printedRows(statement: MonthlyStatement, rows: readonly StatementRow[]): PrintedRow[] {
  const month = parseIsoDay(statement.from)
  const crops = rows.map(({ key, crop, line }): PrintedRow => {
    const name = crop ? cropLabel(crop) : '–'
    const text = line.priceStatus === 'MISSING' ? `${name}, mangler pris` : name
    return {
      kind: 'line',
      key,
      text,
      weight: kgLabel(line.netGrams),
      price: priceCell(line),
      amount: amountCell(line),
      height: lineHeight(text),
    }
  })
  const fees = statement.deliveryFeeLines.map((line): PrintedRow => {
    const text = `Levering ${dayInSentence(line.day, month)}`
    return {
      kind: 'line',
      key: `fee ${line.day}`,
      text,
      weight: '–',
      price: '–',
      amount: amountLabel(Number(line.amount)),
      height: lineHeight(text),
    }
  })
  const others = statement.unweighedLines.map((line): PrintedRow => {
    const source = `${sourceText[line.source]}, ${dayInSentence(line.day, month)}`
    return {
      kind: 'line',
      key: line.id,
      text: line.description,
      source,
      weight: '–',
      price: quantityAndPrice(line.quantity, Number(line.unitPrice)),
      amount: amountLabel(Number(line.amount)),
      height: lineHeight(line.description, source),
    }
  })
  return [
    ...crops,
    ...(fees.length > 0 ? [heading('Levering'), ...fees] : []),
    ...(others.length > 0 ? [heading('Andet'), ...others] : []),
  ]
}

/** The printed statement's rows, one list per A4 page (AC3). */
export function printedPages(
  statement: MonthlyStatement,
  rows: readonly StatementRow[],
  title: string,
  reasons: readonly string[],
): PrintedRow[][] {
  const reasonLines = reasons.reduce((sum, text) => sum + textLines(text, WIDE_CHARACTERS), 0)
  const notice = reasons.length > 0 ? NOTICE + reasonLines * TEXT_LINE : 0
  const documentHead = DOCUMENT_HEAD + textLines(title, TITLE_CHARACTERS) * TITLE_LINE
  return splitIntoPages(printedRows(statement, rows), {
    firstPage: SHEET - documentHead - notice - TABLE_HEAD - PAGE_LINE,
    nextPages: SHEET - textLines(title, WIDE_CHARACTERS) * TEXT_LINE - PAGE_LINE - TABLE_HEAD,
    total: TOTAL,
  })
}
