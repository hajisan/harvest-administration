package dk.harvestadmin.statements;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.YearMonth;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The monthly statement per customer for the administrator (US-MO-01). */
@RestController
@RequestMapping("/api/v1/monthly-statements")
@Tag(name = "Monthly statements")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class MonthlyStatementController {

    private final MonthlyStatementService service;

    MonthlyStatementController(MonthlyStatementService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(
            summary = "A customer's monthly statement as it stands now",
            description = "One line per crop and price with net weight, price per kg and amount, and the total."
                    + " Each weighing counts in the month of its date, and each weighing's amount is rounded to"
                    + " øre before the amounts are added up, so the lines add up to the total.")
    @ApiResponse(responseCode = "200", description = "The statement.")
    @ApiResponse(
            responseCode = "400",
            description = "The customer or the month is missing or invalid.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "403", description = "Not an administrator.", content = @Content)
    @ApiResponse(
            responseCode = "404",
            description = "No such customer in the organisation.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            description = "The customer is not invoiced and has no monthly statement.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    MonthlyStatementResponse statement(
            @AuthenticationPrincipal AuthenticatedUser admin,
            @RequestParam UUID customerId,
            @Parameter(description = "The month, e.g. 2026-03.", schema = @Schema(type = "string", example = "2026-03"))
                    @RequestParam
                    @DateTimeFormat(pattern = "yyyy-MM")
                    YearMonth month) {
        return MonthlyStatementResponse.from(service.statement(admin, customerId, month));
    }
}
