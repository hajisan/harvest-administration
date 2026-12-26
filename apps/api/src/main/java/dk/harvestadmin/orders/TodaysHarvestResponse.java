package dk.harvestadmin.orders;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

/** The kitchens' order lines for a day, and the next day with lines for the page without any. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record TodaysHarvestResponse(
        @Schema(requiredMode = REQUIRED) LocalDate day,
        @Schema(requiredMode = REQUIRED, description = "Every customer's lines, in the order they were entered.")
                List<TodaysHarvestLineResponse> lines,
        @Schema(description = "The first day after this one with order lines. Missing when there is none.")
                LocalDate nextDayWithLines) {

    static TodaysHarvestResponse from(TodaysHarvestService.HarvestDay day) {
        return new TodaysHarvestResponse(
                day.day(),
                day.lines().stream().map(TodaysHarvestLineResponse::from).toList(),
                day.nextDayWithLines().orElse(null));
    }
}
