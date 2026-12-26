package dk.harvestadmin.deliveryfees;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-PR-07 AC1: which amount a delivery uses, and which amounts can be saved. Figures are made up. */
class DeliveryFeeRatesTests {

    private static final DeliveryFeeRates RATES = new DeliveryFeeRates(List.of(
            new DeliveryFeeRates.Rate(LocalDate.parse("2030-06-01"), new BigDecimal("90.00")),
            new DeliveryFeeRates.Rate(LocalDate.parse("2030-01-01"), new BigDecimal("80.00"))));

    @Test
    void deliveryFromTheDateUsesTheNewAmountAndEarlierDeliveriesKeepTheOld() {
        assertThat(RATES.amountOn(LocalDate.parse("2030-05-31"))).contains(new BigDecimal("80.00"));
        assertThat(RATES.amountOn(LocalDate.parse("2030-06-01"))).contains(new BigDecimal("90.00"));
        assertThat(RATES.amountOn(LocalDate.parse("2031-01-01"))).contains(new BigDecimal("90.00"));
    }

    @Test
    void dayBeforeTheFirstAmountHasNone() {
        assertThat(RATES.amountOn(LocalDate.parse("2029-12-31"))).isEmpty();
        assertThat(new DeliveryFeeRates(List.of()).amountOn(LocalDate.parse("2030-01-01"))).isEmpty();
    }

    @Test
    void amountIsStoredWithTwoDecimals() {
        DeliveryFeeRate rate = new DeliveryFeeRate(UUID.randomUUID(), LocalDate.parse("2030-01-01"), new BigDecimal("75.5"));

        assertThat(rate.getAmount()).isEqualTo(new BigDecimal("75.50"));
    }

    @Test
    void zeroIsAllowedButNegativeOrThreeDecimalsAreNot() {
        assertThat(DeliveryFeeRate.validAmount(BigDecimal.ZERO)).isEqualTo(new BigDecimal("0.00"));
        assertThatThrownBy(() -> DeliveryFeeRate.validAmount(new BigDecimal("-1"))).isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> DeliveryFeeRate.validAmount(new BigDecimal("1.005")))
                .isInstanceOf(InvalidValueException.class);
        assertThatThrownBy(() -> DeliveryFeeRate.validAmount(new BigDecimal("1000000")))
                .isInstanceOf(InvalidValueException.class);
    }
}
