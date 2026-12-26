package dk.harvestadmin.statements;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.NOT_REQUIRED;
import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import dk.harvestadmin.deliveryfees.DeliveryDay;
import dk.harvestadmin.unweighedlines.UnweighedLineResponse;
import dk.harvestadmin.unweighedlines.UnweighedLineSource;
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
        @Schema(
                        requiredMode = REQUIRED,
                        description = "One line per delivery day with the delivery fee set, in date order (US-PR-07)."
                                + " Empty for a customer that cannot be charged a delivery fee.")
                List<DeliveryFeeLineResponse> deliveryFeeLines,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "The days in the month with at least one weighing for the customer, in date"
                                + " order, each with whether the delivery fee is set. Empty for a customer that"
                                + " cannot be charged a delivery fee.")
                List<DeliveryDayResponse> deliveryDays,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "The lines without a weighing dated in the month, in date order (US-MO-04).")
                List<UnweighedStatementLineResponse> unweighedLines,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "The lines, the delivery fee lines and the lines without a weighing added up.")
                StatementTotalResponse total) {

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

    /** The delivery fee for one delivery day. */
    public record DeliveryFeeLineResponse(
            @Schema(requiredMode = REQUIRED) LocalDate day,
            @Schema(requiredMode = REQUIRED, description = "The amount valid on the day.", example = "100.00")
                    BigDecimal amount) {

        static DeliveryFeeLineResponse from(DeliveryDay day) {
            return new DeliveryFeeLineResponse(day.day(), day.amount());
        }
    }

    /** A day with weighings for the customer, a delivery, and whether its delivery fee is set. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record DeliveryDayResponse(
            @Schema(requiredMode = REQUIRED) LocalDate day,
            @Schema(requiredMode = REQUIRED) boolean feeSet,
            @Schema(
                            requiredMode = NOT_REQUIRED,
                            description = "The amount valid on the day. Missing before the first amount, when the fee"
                                    + " cannot be set.",
                            example = "100.00")
                    BigDecimal amount) {

        static DeliveryDayResponse from(DeliveryDay day) {
            return new DeliveryDayResponse(day.day(), day.feeSet(), day.amount());
        }
    }

    /** Something not weighed, e.g. a bucket of flowers: a quantity at a price per piece. */
    public record UnweighedStatementLineResponse(
            @Schema(requiredMode = REQUIRED) UUID id,
            @Schema(requiredMode = REQUIRED) LocalDate day,
            @Schema(requiredMode = REQUIRED, example = "Bucket of flowers") String description,
            @Schema(requiredMode = REQUIRED, example = "3") int quantity,
            @Schema(requiredMode = REQUIRED, description = "Kroner per piece.", example = "200.00")
                    BigDecimal unitPrice,
            @Schema(
                            requiredMode = REQUIRED,
                            description = "The quantity times the price per piece, exact in øre.",
                            example = "600.00")
                    BigDecimal amount,
            @Schema(requiredMode = REQUIRED, description = "Registered in Vejning or added on the statement.")
                    UnweighedLineSource source) {

        static UnweighedStatementLineResponse from(UnweighedLineResponse line) {
            return new UnweighedStatementLineResponse(
                    line.id(),
                    line.lineDate(),
                    line.description(),
                    line.quantity(),
                    line.unitPrice(),
                    line.amount(),
                    line.source());
        }
    }

    /** The statement's lines added up. */
    public record StatementTotalResponse(
            @Schema(requiredMode = REQUIRED, example = "12") int weighings,
            @Schema(requiredMode = REQUIRED, description = "Net grams of every line.", example = "89500")
                    long netGrams,
            @Schema(
                            requiredMode = REQUIRED,
                            description = "The amounts of the lines, the delivery fee lines and the lines without a"
                                    + " weighing added up.",
                            example = "9899.50")
                    BigDecimal amount,
            @Schema(requiredMode = REQUIRED, description = "Weighings missing a price.", example = "1")
                    int missingPriceWeighings,
            @Schema(requiredMode = REQUIRED, description = "Net grams of the weighings missing a price.", example = "3500")
                    long missingPriceGrams,
            @Schema(requiredMode = REQUIRED, description = "Delivery fee lines.", example = "2") int deliveryFees,
            @Schema(requiredMode = REQUIRED, description = "The delivery fee lines' amounts added up.", example = "200.00")
                    BigDecimal deliveryFeeAmount,
            @Schema(requiredMode = REQUIRED, description = "Lines without a weighing.", example = "1")
                    int unweighedLines,
            @Schema(
                            requiredMode = REQUIRED,
                            description = "The lines without a weighing's amounts added up. Never in netGrams.",
                            example = "600.00")
                    BigDecimal unweighedAmount) {}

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
                statement.feeLines().stream().map(DeliveryFeeLineResponse::from).toList(),
                statement.deliveryDays().stream().map(DeliveryDayResponse::from).toList(),
                statement.unweighedLines().stream()
                        .map(UnweighedStatementLineResponse::from)
                        .toList(),
                new StatementTotalResponse(
                        total.weighings(),
                        total.netGrams(),
                        total.amount(),
                        total.missingPriceWeighings(),
                        total.missingPriceGrams(),
                        total.deliveryFees(),
                        total.deliveryFeeAmount(),
                        total.unweighedLines(),
                        total.unweighedAmount()));
    }
}
