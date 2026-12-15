package dk.harvestadmin.spreadsheetimport;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** Crop names from the spreadsheet as name and variety (D7 in docs/design/data-model.md). */
class CropNameTests {

    @Test
    void theVarietyFollowsTheFirstComma() {
        assertThat(CropName.of("Kale, Red Russian")).isEqualTo(new CropName("Kale", "Red Russian"));
        assertThat(CropName.of("Tomato, Cherry, yellow")).isEqualTo(new CropName("Tomato", "Cherry, yellow"));
    }

    @Test
    void withoutACommaThereIsNoVariety() {
        assertThat(CropName.of("Spinach")).isEqualTo(new CropName("Spinach", null));
        assertThat(CropName.of("Spinach,")).isEqualTo(new CropName("Spinach", null));
    }
}
