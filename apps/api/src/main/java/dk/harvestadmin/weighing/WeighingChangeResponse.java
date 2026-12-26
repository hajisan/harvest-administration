package dk.harvestadmin.weighing;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** One entry in a weighing's history, with the name of the user who made it, never their e-mail. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record WeighingChangeResponse(
        @Schema(requiredMode = REQUIRED) WeighingChangeKind kind,
        @Schema(requiredMode = REQUIRED) Instant at,
        @Schema(requiredMode = REQUIRED, example = "Test Gardener") String byName,
        @Schema(description = "The values before an update. Missing for the other kinds.")
                WeighingValuesResponse before,
        @Schema(description = "The values after a registration or an update. Missing for a deletion or a restore.")
                WeighingValuesResponse after) {

    static List<WeighingChangeResponse> from(WeighingHistory history) {
        return history.changes().stream()
                .map(change -> new WeighingChangeResponse(
                        change.kind(),
                        change.at(),
                        nameOf(history.names(), change.by()),
                        WeighingValuesResponse.from(change.before()),
                        WeighingValuesResponse.from(change.after())))
                .toList();
    }

    /** Every change is made by a user in the weighing's organisation, so the name is always there. */
    private static String nameOf(Map<UUID, String> names, UUID userId) {
        String name = names.get(userId);
        if (name == null) {
            throw new IllegalStateException("User " + userId + " is not in the weighing's organisation");
        }
        return name;
    }
}
