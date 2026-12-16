package dk.harvestadmin.weighing;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface WeighingRevisionRepository extends JpaRepository<WeighingRevision, UUID> {

    /** The weighing's changes in the order they were made (ADR-0005: only in the organisation). */
    @Query("""
            select r from WeighingRevision r
            where r.organisationId = :organisationId and r.weighingId = :weighingId
            order by r.seq
            """)
    List<WeighingRevision> findOfWeighing(UUID organisationId, UUID weighingId);
}
