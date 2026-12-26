package dk.harvestadmin.organisation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dk.harvestadmin.common.InvalidValueException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * The rules for the organic certification number (US-MD-05), without Spring or a database. The
 * numbers are fictional (AC2).
 */
class OrganisationTests {

    private final Organisation organisation = new Organisation(UUID.randomUUID(), "Example Farm");

    @Test
    void organisationHasNoCertNumberUntilOneIsEntered() {
        assertThat(organisation.getOrganicCertNumber()).isNull();
    }

    @Test
    void certNumberIsStoredWithoutSurroundingSpaces() {
        organisation.changeOrganicCertNumber("  DK-ØKO-000 ");

        assertThat(organisation.getOrganicCertNumber()).isEqualTo("DK-ØKO-000");
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void blankCertNumberRemovesIt(String blank) {
        organisation.changeOrganicCertNumber("DK-ØKO-000");

        organisation.changeOrganicCertNumber(blank);

        assertThat(organisation.getOrganicCertNumber()).isNull();
    }

    @Test
    void certNumberOf50CharactersIsAccepted() {
        organisation.changeOrganicCertNumber("9".repeat(50));

        assertThat(organisation.getOrganicCertNumber()).hasSize(50);
    }

    @Test
    void tooLongCertNumberIsRejectedAndTheOldOneKept() {
        organisation.changeOrganicCertNumber("DK-ØKO-000");

        assertThatThrownBy(() -> organisation.changeOrganicCertNumber("9".repeat(51)))
                .isInstanceOf(InvalidValueException.class);
        assertThat(organisation.getOrganicCertNumber()).isEqualTo("DK-ØKO-000");
    }
}
