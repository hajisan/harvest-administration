package dk.harvestadmin.deliveryfees;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface DeliveryFeeRateRepository extends JpaRepository<DeliveryFeeRate, UUID> {

    List<DeliveryFeeRate> findByOrganisationIdOrderByValidFrom(UUID organisationId);

    Optional<DeliveryFeeRate> findByOrganisationIdAndValidFrom(UUID organisationId, LocalDate validFrom);
}
