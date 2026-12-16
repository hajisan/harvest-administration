import { Plus } from 'lucide-react'
import { useState } from 'react'
import type { Crop } from '../crops/cropsApi'
import type { Customer } from '../customers/customersApi'
import { Button } from '../ui/Button'
import { NamedCustomerFilter } from '../ui/CustomerFilter'
import type { Day } from '../weeks/weeks'
import { customerPriceSavedText, overlapForCustomerText } from './customerPriceText'
import type { CustomerPrice, CustomerPricesApi } from './customerPricesApi'
import { NewPriceForm } from './NewPriceForm'
import { PricePeriod } from './PricePeriod'
import { priceOn } from './priceText'

interface Props {
  crop: Crop
  /** The crop inside a sentence: "spinat". */
  cropName: string
  /** The customers that can be chosen, in the order of the customer list. */
  customers: readonly Customer[]
  /** The crop's customer prices, every customer, the oldest first. */
  prices: readonly CustomerPrice[]
  /** Today as an ISO date, to mark the price valid today. */
  day: string
  current: Day
  canEdit: boolean
  api: CustomerPricesApi
  onChanged(message: string): void
  onSessionEnded(): void
}

/**
 * The crop's customer prices on Priser (US-PR-03): the customer row chooses whose prices are shown,
 * the chosen customer's periods follow, and administrators give the customer its own price behind a
 * closed button. A customer without one uses the price for every customer.
 */
export function CustomerPrices({
  crop,
  cropName,
  customers,
  prices,
  day,
  current,
  canEdit,
  api,
  onChanged,
  onSessionEnded,
}: Props) {
  // Chosen once when the crop opens: the first customer with its own price, else the first
  // customer. It stays chosen when its last own price is deleted, so the view does not jump.
  const [chosenId, setChosenId] = useState<string | undefined>(
    () =>
      (
        customers.find((customer) => prices.some((price) => price.customerId === customer.id)) ??
        customers[0]
      )?.id,
  )
  const [adding, setAdding] = useState(false)
  const chosen = customers.find((customer) => customer.id === chosenId) ?? customers[0]

  if (!chosen) {
    return (
      <section className="app-customer-prices" aria-labelledby="customer-prices-heading">
        <h3 id="customer-prices-heading" className="title-3">
          Kundepriser
        </h3>
        <p className="app-muted">
          Der er ingen kunder endnu. En administrator opretter dem under Indstillinger.
        </p>
      </section>
    )
  }

  const own = prices.filter((price) => price.customerId === chosen.id)
  const validToday = priceOn(own, day)

  function choose(customerId: string) {
    setChosenId(customerId)
    setAdding(false)
  }

  return (
    <section className="app-customer-prices" aria-labelledby="customer-prices-heading">
      <h3 id="customer-prices-heading" className="title-3">
        Kundepriser
      </h3>
      <NamedCustomerFilter
        label="Kundepris for"
        customers={customers}
        chosen={chosen.id}
        onChoose={choose}
      />
      {own.length === 0 ? (
        <p className="app-muted">{chosen.name} bruger prisen for alle kunder.</p>
      ) : (
        <ul className="app-periods" aria-label={`Priser for ${chosen.name}`}>
          {[...own].reverse().map((price) => (
            <PricePeriod
              key={`${price.id}-${price.validTo ?? ''}-${price.pricePerKg}`}
              price={price}
              cropName={cropName}
              customerName={chosen.name}
              current={current}
              validToday={price.id === validToday?.id}
              canEdit={canEdit}
              changePrice={(pricePerKg) => api.changePrice(price.id, pricePerKg)}
              remove={() => api.remove(price.id)}
              onChanged={onChanged}
              onSessionEnded={onSessionEnded}
            />
          ))}
        </ul>
      )}
      {canEdit &&
        (adding ? (
          <NewPriceForm
            key={chosen.id}
            label={`Ny pris for ${chosen.name}`}
            title={`Egen pris for ${chosen.name}`}
            help={
              <>
                Gælder kun for {chosen.name} fra mandag i ugen. Med en til-uge gælder den til og med
                søndag i den uge, og derefter bruger {chosen.name} prisen for alle kunder igen. Uden
                til-uge gælder den, til næste pris for {chosen.name} begynder.
              </>
            }
            initialYear={current.year}
            withLastWeek
            overlapText={overlapForCustomerText(chosen.name)}
            save={(period) => api.create({ cropId: crop.id, customerId: chosen.id, ...period })}
            onSaved={(price) => {
              setAdding(false)
              onChanged(customerPriceSavedText(cropName, chosen.name, price, current))
            }}
            onSessionEnded={onSessionEnded}
          />
        ) : (
          <span className="app-actions">
            <Button icon={Plus} onClick={() => setAdding(true)}>
              Sæt egen pris for {chosen.name}
            </Button>
          </span>
        ))}
    </section>
  )
}
