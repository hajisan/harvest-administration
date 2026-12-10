package dk.harvestadmin.organisation;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/** The organic certification number as the administrator enters it. Empty or missing removes it. */
public record OrganicCertNumberRequest(
        @Schema(maxLength = Organisation.MAX_CERT_NUMBER_LENGTH, example = "DK-ØKO-000")
                @Size(max = Organisation.MAX_CERT_NUMBER_LENGTH)
                String organicCertNumber) {}
