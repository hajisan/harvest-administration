package dk.harvestadmin.organisation;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.NOT_REQUIRED;
import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;

/** The user's own farm as every role sees it, e.g. for the name in the header (US-MD-05). */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record OrganisationResponse(
        @Schema(requiredMode = REQUIRED, example = "Example Farm") String name,
        @Schema(
                        requiredMode = NOT_REQUIRED,
                        description = "Organic certification number. Missing until the administrator enters one.",
                        example = "DK-ØKO-000")
                String organicCertNumber) {

    static OrganisationResponse from(Organisation organisation) {
        return new OrganisationResponse(organisation.getName(), organisation.getOrganicCertNumber());
    }
}
