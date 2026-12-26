package dk.harvestadmin.overview;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * The harvest record for the organic inspection (US-OV-05): net weight only, in grams, per week and
 * customer, per crop and day. Optional values are left out when missing.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record HarvestRecordResponse(
        @Schema(requiredMode = REQUIRED) LocalDate from,
        @Schema(requiredMode = REQUIRED) LocalDate to,
        @Schema(requiredMode = REQUIRED, description = "The day the record was made, in Danish time.")
                LocalDate madeOn,
        @Schema(requiredMode = REQUIRED) String organisationName,
        @Schema(
                        description = "The farm's organic certification number. Missing until the administrator"
                                + " enters one.",
                        example = "12345")
                String organicCertNumber,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "Net grams per customer in the period, in the overview's order and for the"
                                + " same customers as the overview's totals.")
                List<HarvestRecordCustomerResponse> customers,
        @Schema(requiredMode = REQUIRED, description = "Net grams of all customers in the period.", example = "12400")
                long netGrams,
        @Schema(
                        requiredMode = REQUIRED,
                        description = "One section per ISO week and customer with weighings, week by week, and the"
                                + " customers of a week in the overview's order.")
                List<HarvestRecordSectionResponse> sections) {

    /** One customer's net grams in the whole period. */
    public record HarvestRecordCustomerResponse(
            @Schema(requiredMode = REQUIRED) UUID customerId,
            @Schema(requiredMode = REQUIRED) String name,
            @Schema(requiredMode = REQUIRED, example = "12400") long netGrams) {}

    /** One customer's weighings in one ISO week, only the days inside the period. */
    public record HarvestRecordSectionResponse(
            @Schema(requiredMode = REQUIRED, example = "2030") int weekYear,
            @Schema(requiredMode = REQUIRED, example = "10") int week,
            @Schema(requiredMode = REQUIRED, description = "The week's Monday, also when it is before the period.")
                    LocalDate monday,
            @Schema(requiredMode = REQUIRED) UUID customerId,
            @Schema(requiredMode = REQUIRED) String customerName,
            @Schema(requiredMode = REQUIRED, description = "Categories sorted by name, only those weighed.")
                    List<HarvestRecordCategoryResponse> categories,
            @Schema(requiredMode = REQUIRED, example = "12400") long netGrams) {}

    /** The crops of one category weighed in the section. */
    public record HarvestRecordCategoryResponse(
            @Schema(requiredMode = REQUIRED) String name,
            @Schema(requiredMode = REQUIRED, description = "Sorted by name and variety.")
                    List<HarvestRecordCropResponse> crops,
            @Schema(requiredMode = REQUIRED, example = "3400") long netGrams) {}

    /** One crop with its net grams per day and in the week. */
    public record HarvestRecordCropResponse(
            @Schema(requiredMode = REQUIRED) UUID cropId,
            @Schema(requiredMode = REQUIRED) String name,
            String variety,
            @Schema(requiredMode = REQUIRED, description = "Only the days with weighings, in date order.")
                    List<HarvestRecordDayResponse> days,
            @Schema(requiredMode = REQUIRED, example = "3400") long netGrams) {}

    /** The net grams of one crop for one customer on one day. */
    public record HarvestRecordDayResponse(
            @Schema(requiredMode = REQUIRED) LocalDate day,
            @Schema(requiredMode = REQUIRED, example = "1250") long netGrams) {}

    static HarvestRecordResponse from(HarvestRecord record) {
        HarvestRecord.Head head = record.head();
        return new HarvestRecordResponse(
                head.from(),
                head.to(),
                head.madeOn(),
                head.organisationName(),
                head.organicCertNumber(),
                record.totals().customers().stream()
                        .map(line -> new HarvestRecordCustomerResponse(
                                line.customer().id(),
                                line.customer().name(),
                                line.totals().netGrams()))
                        .toList(),
                record.totals().total().netGrams(),
                record.sections().stream().map(HarvestRecordResponse::section).toList());
    }

    private static HarvestRecordSectionResponse section(HarvestRecord.Section section) {
        return new HarvestRecordSectionResponse(
                section.weekYear(),
                section.week(),
                section.monday(),
                section.customer().id(),
                section.customer().name(),
                section.categories().stream()
                        .map(group -> new HarvestRecordCategoryResponse(
                                group.name(),
                                group.crops().stream().map(HarvestRecordResponse::crop).toList(),
                                group.netGrams()))
                        .toList(),
                section.netGrams());
    }

    private static HarvestRecordCropResponse crop(HarvestRecord.CropRow row) {
        return new HarvestRecordCropResponse(
                row.cropId(),
                row.name(),
                row.variety(),
                row.days().stream()
                        .map(day -> new HarvestRecordDayResponse(day.day(), day.netGrams()))
                        .toList(),
                row.netGrams());
    }
}
