package dk.harvestadmin.containers;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

/** A container as every role in the organisation sees it. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ContainerResponse(
        @Schema(requiredMode = REQUIRED) UUID id,
        @Schema(requiredMode = REQUIRED) String name,
        @Schema(requiredMode = REQUIRED) ContainerIcon icon,
        @Schema(requiredMode = REQUIRED, description = "Empty weight in grams.") int tareGrams,
        @Schema(description = "Missing when the container counts as no other container.")
                ContainerCountsAs countsAs) {

    static ContainerResponse from(Container container) {
        return new ContainerResponse(
                container.getId(),
                container.getName(),
                container.getIcon(),
                container.getTareGrams(),
                container.getCountsAs().map(ContainerCountsAs::from).orElse(null));
    }
}
