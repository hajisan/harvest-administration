package dk.harvestadmin.weighing;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/**
 * Writes every change to a weighing to its history in the transaction that makes it, and reads the
 * history back (US-VE-02, BR-10). Called by the weighing service and by the price listener, which
 * have already checked who may make the change.
 */
@Component
class WeighingRevisions {

    private final WeighingRevisionRepository revisions;
    private final ObjectMapper json;
    private final Clock clock;

    WeighingRevisions(WeighingRevisionRepository revisions, ObjectMapper json, Clock clock) {
        this.revisions = revisions;
        this.json = json;
        this.clock = clock;
    }

    /**
     * Records a correction or a new price with the values before and after. A change that changed
     * nothing, e.g. a correction sent with the same values, is not recorded.
     */
    void updated(Weighing weighing, WeighingValues before, UUID by) {
        WeighingValues after = weighing.values();
        if (before.sameAs(after)) {
            return;
        }
        revisions.save(new WeighingRevision(
                weighing, WeighingChangeKind.UPDATE, write(before), write(after), by, Instant.now(clock)));
    }

    /** Records a deletion at the time stored on the weighing. */
    void deleted(Weighing weighing) {
        revisions.save(new WeighingRevision(
                weighing, WeighingChangeKind.DELETE, null, null, weighing.getDeletedBy(), weighing.getDeletedAt()));
    }

    /** Records a restore. */
    void restored(Weighing weighing, UUID by) {
        revisions.save(
                new WeighingRevision(weighing, WeighingChangeKind.RESTORE, null, null, by, Instant.now(clock)));
    }

    /** The weighing's registration and every change after it, in order (AC3). */
    List<WeighingChange> historyOf(Weighing weighing) {
        List<WeighingChange> changes = revisions.findOfWeighing(weighing.getOrganisationId(), weighing.getId()).stream()
                .map(revision -> new WeighingChange(
                        revision.getChangeType(),
                        revision.getChangedAt(),
                        revision.getChangedBy(),
                        read(revision.getOldValues()),
                        read(revision.getNewValues())))
                .toList();
        return WeighingChange.historyOf(weighing, changes);
    }

    private String write(WeighingValues values) {
        return json.writeValueAsString(values);
    }

    private WeighingValues read(String values) {
        return values == null ? null : json.readValue(values, WeighingValues.class);
    }
}
