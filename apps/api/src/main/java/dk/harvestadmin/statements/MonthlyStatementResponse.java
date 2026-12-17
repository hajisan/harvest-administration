package dk.harvestadmin.statements;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.NOT_REQUIRED;
import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import dk.harvestadmin.weighing.PriceStatus;
import dk.harvestadmin.weighing.StatementLineTotal;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** A customer's monthly statement as it stands now, the basis for the monthly invoice (US-MO-01). */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record MonthlyStatementResponse(
        @Schema(requiredMode = REQUIRED) UUID customerId,
        @Schema(requiredMode = REQUIRED) String customerName,
        @Schema(requiredMode = REQUIRED, example = "2026-03") String month,
        @Schema(requiredMode = REQUIRED, description = "The month's first day.") LocalDate from,
        @Schema(requiredMode = REQUIRED, description = "The month's last day.") LocalDate to,
        @Schema(requiredMode = REQUIRED, description = "The farm's name for the statement's head.")
                String organisationName,
        @Schema(
                        requiredMode = NOT_REQUIRED,
                        description = "The farm's organic certification number. Missing until the administrator"
                                + " enters one.")
                String organicCertNumber,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "One line per crop and price. Weighings marked free and weighings missing a"
                                + " price are lines of their own. Not sorted by name: the crop's name and category"
                                + " come from the crops.")
                List<StatementLineResponse> lines,
        @Schema(requiredMode = REQUIRED, description = "The lines added up.") StatementTotalResponse total) {

    /** One crop at one price in the month. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record StatementLineResponse(
            @Schema(requiredMode = REQUIRED) UUID cropId,
            @Schema(requiredMode = REQUIRED) PriceStatus priceStatus,
            @Schema(
                            requiredMode = NOT_REQUIRED,
                            description = "The price copied onto the weighings. Missing for weighings marked free"
                                    + " or missing a price.",
                            example = "120.00")
                    BigDecimal pricePerKg,
            @Schema(requiredMode = REQUIRED, example = "4") int weighings,
            @Schema(requiredMode = REQUIRED, example = "29000") long netGrams,
            @Schema(
                            requiredMode = REQUIRED,
                            description = "The weighings' amounts in kr., each rounded to øre before they are added"
                                    + " up. 0 for weighings marked free or missing a price.",
                            example = "3480.00")
                    BigDecimal amount) {

        static StatementLineResponse from(StatementLineTotal line) {
            return new StatementLineResponse(
                    line.cropId(),
                    line.priceStatus(),
                    line.pricePerKg(),
                    line.weighings(),
                    line.netGrams(),
                    line.amount());
        }
    }

    /** The statement's lines added up. */
    public record StatementTotalResponse(
            @Schema(requiredMode = REQUIRED, example = "12") int weighings,
            @Schema(requiredMode = REQUIRED, description = "Net grams of every line.", example = "89500")
                    long netGrams,
            @Schema(requiredMode = REQUIRED, description = "The lines' amounts added up.", example = "9299.50")
                    BigDecimal amount,
            @Schema(requiredMode = REQUIRED, description = "Weighings missing a price.", example = "1")
                    int missingPriceWeighings,
            @Schema(requiredMode = REQUIRED, description = "Net grams of the weighings missing a price.", example = "3500")
                    long missingPriceGrams) {}

    static MonthlyStatementResponse from(MonthlyStatement statement) {
        MonthlyStatement.Total total = statement.total();
        return new MonthlyStatementResponse(
                statement.customer().id(),
                statement.customer().name(),
                statement.month().toString(),
                statement.month().atDay(1),
                statement.month().atEndOfMonth(),
                statement.organisationName(),
                statement.organicCertNumber(),
                statement.lines().stream().map(StatementLineResponse::from).toList(),
                new StatementTotalResponse(
                        total.weighings(),
                        total.netGrams(),
                        total.amount(),
                        total.missingPriceWeighings(),
                        total.missingPriceGrams()));
    }
}
