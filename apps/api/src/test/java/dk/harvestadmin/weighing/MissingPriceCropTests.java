package dk.harvestadmin.weighing;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** US-VE-03 AC1: the weighings missing a price are shown per crop. */
class MissingPriceCropTests {

    private static final UUID SQUASH = UUID.randomUUID();
    private static final UUID PARSNIP = UUID.randomUUID();

    @Test
    void groupsByCropWithTheCropOfTheOldestWeighingFirstAndKeepsTheOrder() {
        Weighing squashMonday = weighing(SQUASH, "2030-07-29");
        Weighing parsnipTuesday = weighing(PARSNIP, "2030-07-30");
        Weighing squashWednesday = weighing(SQUASH, "2030-07-31");

        List<MissingPriceCrop> crops =
                MissingPriceCrop.groupByCrop(List.of(squashMonday, parsnipTuesday, squashWednesday));

        assertThat(crops).extracting(MissingPriceCrop::cropId).containsExactly(SQUASH, PARSNIP);
        assertThat(crops.get(0).weighings()).containsExactly(squashMonday, squashWednesday);
        assertThat(crops.get(1).weighings()).containsExactly(parsnipTuesday);
    }

    @Test
    void noWeighingsGiveNoCrops() {
        assertThat(MissingPriceCrop.groupByCrop(List.of())).isEmpty();
    }

    private static Weighing weighing(UUID cropId, String day) {
        return new Weighing(
                UUID.randomUUID(),
                cropId,
                UUID.randomUUID(),
                LocalDate.parse(day),
                Tare.none(),
                1_000,
                null,
                UUID.randomUUID(),
                Instant.parse(day + "T08:00:00Z"));
    }
}
