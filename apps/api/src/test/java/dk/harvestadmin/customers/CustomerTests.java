package dk.harvestadmin.customers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

/** Business rules of a customer (US-MD-02), without Spring or a database. */
class CustomerTests {

    private static final UUID ORGANISATION = UUID.randomUUID();

    @Test
    void newCustomerKeepsNameAndInvoicedAndIsNotArchived() {
        Customer restaurantA = new Customer(ORGANISATION, " Restaurant A ", true);

        assertThat(restaurantA.getName()).isEqualTo("Restaurant A");
        assertThat(restaurantA.isInvoiced()).isTrue();
        assertThat(restaurantA.isArchived()).isFalse();
    }

    @Test
    void customerCanBeMarkedInvoicedOrNotInvoiced() {
        Customer farmShop = new Customer(ORGANISATION, "Farm shop", true);

        farmShop.change("Farm shop", false);
        assertThat(farmShop.isInvoiced()).isFalse();

        farmShop.change("Farm shop", true);
        assertThat(farmShop.isInvoiced()).isTrue();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void missingNameIsRejected(String name) {
        assertThatThrownBy(() -> new Customer(ORGANISATION, name, true)).isInstanceOf(InvalidValueException.class);
    }

    @Test
    void tooLongNameIsRejected() {
        String tooLong = "R".repeat(Customer.MAX_NAME_LENGTH + 1);

        assertThatThrownBy(() -> new Customer(ORGANISATION, tooLong, true)).isInstanceOf(InvalidValueException.class);
    }

    @Test
    void archivedCustomerKeepsNameAndInvoicedAndCanBeRestored() {
        Customer restaurantB = new Customer(ORGANISATION, "Restaurant B", true);

        restaurantB.archive();
        assertThat(restaurantB.isArchived()).isTrue();
        assertThat(restaurantB.getName()).isEqualTo("Restaurant B");
        assertThat(restaurantB.isInvoiced()).isTrue();

        restaurantB.restore();
        assertThat(restaurantB.isArchived()).isFalse();
    }
}
