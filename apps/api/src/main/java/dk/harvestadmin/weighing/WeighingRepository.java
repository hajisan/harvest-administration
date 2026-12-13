package dk.harvestadmin.weighing;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface WeighingRepository extends JpaRepository<Weighing, UUID> {

    /** The organisation's weighings on the day, the newest first (ADR-0005). */
    @Query("""
            select w from Weighing w
            where w.organisationId = :organisationId and w.weighedOn = :day
            order by w.createdAt desc
            """)
    List<Weighing> findOnDay(UUID organisationId, LocalDate day);
}
