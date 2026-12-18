package dk.harvestadmin.overview;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The harvest record for the organic inspection (US-OV-05), for the administrator. */
@RestController
@RequestMapping("/api/v1/overview")
@Tag(name = "Overview")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class HarvestRecordController {

    private final HarvestRecordService service;

    HarvestRecordController(HarvestRecordService service) {
        this.service = service;
    }

    @GetMapping("/harvest-record")
    @Operation(
            summary = "Net weight per crop and day, per week and customer, from one day to another",
            description = "Both days are included, and each weighing counts on its own date, so a week at the"
                    + " edge of the period only has its days inside it. Counted as the totals per customer and"
                    + " per crop, so the grams are the same. Weighings missing a price or marked free count in"
                    + " the weight, deleted ones do not.")
    @ApiResponse(responseCode = "200", description = "The harvest record.")
    @ApiResponse(
            responseCode = "400",
            description = "A day is missing or invalid, or the period starts after it ends.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = "Not an administrator.", content = @Content)
    HarvestRecordResponse harvestRecord(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @Parameter(description = "The first day, e.g. 2026-01-01.") @RequestParam LocalDate from,
            @Parameter(description = "The last day, e.g. 2026-12-31.") @RequestParam LocalDate to) {
        return HarvestRecordResponse.from(service.record(admin, from, to));
    }
}
