package dk.harvestadmin.crops;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

/** A category as every role in the organisation sees it. */
public record CategoryResponse(@Schema(requiredMode = REQUIRED) UUID id, @Schema(requiredMode = REQUIRED) String name) {

    static CategoryResponse from(Category value) {
        return new CategoryResponse(value.getId(), value.getName());
    }
}
