package dk.harvestadmin.weighing;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * One entry in a weighing's history (US-VE-02 AC3): what happened, when and by whom, and for a
 * registration or an update the values it left. An update also has the values before it.
 *
 * @param before the values before an update, else {@code null}
 * @param after the values after a registration or an update, else {@code null}
 */
record WeighingChange(
        WeighingChangeKind kind, Instant at, UUID by, WeighingValues before, WeighingValues after) {

    WeighingChange {
        Objects.requireNonNull(kind);
        Objects.requireNonNull(at);
        Objects.requireNonNull(by);
    }

    /**
     * The whole history of a weighing in order: its registration first, then its revisions. The
     * values it was registered with are the values before its first update, or its values now if it
     * was never updated. The registration has the server's time like the revisions, because the
     * history is an audit trail and the time on the device is what the client says it is.
     */
    static List<WeighingChange> historyOf(Weighing weighing, List<WeighingChange> revisions) {
        WeighingValues registered = revisions.stream()
                .filter(change -> change.kind() == WeighingChangeKind.UPDATE)
                .findFirst()
                .map(WeighingChange::before)
                .orElseGet(weighing::values);
        List<WeighingChange> history = new ArrayList<>();
        history.add(new WeighingChange(
                WeighingChangeKind.REGISTER, weighing.getCreatedAt(), weighing.getCreatedBy(), null, registered));
        history.addAll(revisions);
        return history;
    }
}
