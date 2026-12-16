package dk.harvestadmin.weighing;

import dk.harvestadmin.common.OrganisationOwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;
import org.hibernate.annotations.ColumnTransformer;

/**
 * One change to a weighing after it was registered, with who made it and when (US-VE-02, BR-10). A
 * correction or a new price keeps the values before and after as JSON, so the history shows what
 * changed even after later changes. Revisions are only ever added.
 */
@Entity
@Table(name = "weighing_revision")
class WeighingRevision extends OrganisationOwnedEntity {

    /** Given by the database in the order the revisions are saved. */
    @Column(insertable = false, updatable = false)
    private Long seq;

    @Column(name = "weighing_id", nullable = false, updatable = false)
    private UUID weighingId;

    @Column(name = "change_type", nullable = false, updatable = false)
    @Enumerated(EnumType.STRING)
    private WeighingChangeKind changeType;

    @Column(name = "old_values", updatable = false, columnDefinition = "jsonb")
    @ColumnTransformer(write = "?::jsonb")
    private String oldValues;

    @Column(name = "new_values", updatable = false, columnDefinition = "jsonb")
    @ColumnTransformer(write = "?::jsonb")
    private String newValues;

    @Column(name = "changed_by", nullable = false, updatable = false)
    private UUID changedBy;

    @Column(name = "changed_at", nullable = false, updatable = false)
    private Instant changedAt;

    protected WeighingRevision() {
        // For JPA.
    }

    WeighingRevision(
            Weighing weighing,
            WeighingChangeKind changeType,
            String oldValues,
            String newValues,
            UUID changedBy,
            Instant changedAt) {
        super(weighing.getOrganisationId());
        if (changeType == WeighingChangeKind.REGISTER) {
            throw new IllegalArgumentException("The registration is read from the weighing itself");
        }
        this.weighingId = Objects.requireNonNull(weighing.getId());
        this.changeType = changeType;
        this.oldValues = oldValues;
        this.newValues = newValues;
        this.changedBy = Objects.requireNonNull(changedBy);
        this.changedAt = Objects.requireNonNull(changedAt);
    }

    WeighingChangeKind getChangeType() {
        return changeType;
    }

    /** The values before an update as JSON, or {@code null} for a deletion or a restore. */
    String getOldValues() {
        return oldValues;
    }

    /** The values after an update as JSON, or {@code null} for a deletion or a restore. */
    String getNewValues() {
        return newValues;
    }

    UUID getChangedBy() {
        return changedBy;
    }

    Instant getChangedAt() {
        return changedAt;
    }
}
