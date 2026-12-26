package dk.harvestadmin.unweighedlines;

import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.Role;
import dk.harvestadmin.common.ConflictException;
import dk.harvestadmin.common.NotFoundException;
import dk.harvestadmin.customers.CustomerResponse;
import dk.harvestadmin.customers.CustomerService;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Lines without a weighing (US-MO-04). A gardener registers them in Vejning dated today or
 * yesterday, the day on the device, and changes or removes the ones from Vejning on those days. The
 * administrator adds, changes and removes any line, also on the monthly statement. Kitchens have no
 * access (AC8). Every method only sees the user's own organisation (ADR-0005).
 *
 * <p>Public, because the monthly statement reads the month's lines through it (ADR-0009).
 */
@Service
public class UnweighedLineService {

    /** The API's texts for the refusals, which the web app and the tests tell apart. */
    static final String NOT_INVOICED = "The customer is not invoiced";

    static final String DAY_NOT_ALLOWED = "A gardener registers and changes lines dated today or yesterday";
    static final String STATEMENT_ONLY_ADMIN = "Only an administrator adds and changes lines on the monthly statement";
    static final String KEY_USED_ELSEWHERE = "The key belongs to another line";

    private final UnweighedLineRepository lines;
    private final CustomerService customers;
    private final Clock clock;

    UnweighedLineService(UnweighedLineRepository lines, CustomerService customers, Clock clock) {
        this.lines = lines;
        this.customers = customers;
        this.clock = clock;
    }

    /** The lines registered in Vejning on the day, for the list «Uden vejning» there. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public List<UnweighedLineResponse> registeredInVejningOn(AuthenticatedUser user, LocalDate day) {
        return lines.findCountingOn(user.organisationId(), day, UnweighedLineSource.VEJNING).stream()
                .map(UnweighedLineResponse::from)
                .toList();
    }

    /**
     * Registers a line for an invoiced customer that is not archived (AC1, AC2, AC4). A line already
     * registered with the request's key is answered again before anything is checked, so saving
     * again after a lost answer, or from the offline queue (US-OF-02), never saves it twice.
     */
    @Transactional
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public RegisteredUnweighedLine register(
            AuthenticatedUser user,
            UUID idempotencyKey,
            UnweighedLineSource source,
            LocalDate lineDate,
            UnweighedLineValues values) {
        Optional<UnweighedLine> earlier = earlierWithKey(user, idempotencyKey, values);
        if (earlier.isPresent()) {
            return new RegisteredUnweighedLine(UnweighedLineResponse.from(earlier.get()), true);
        }
        CustomerResponse customer = customers.get(user, values.customerId());
        requireMayRegister(user, source, lineDate);
        requireChoosable(user, customer);
        UnweighedLine line = lines.saveAndFlush(new UnweighedLine(
                user.organisationId(), idempotencyKey, source, lineDate, values, user.id(), Instant.now(clock)));
        return new RegisteredUnweighedLine(UnweighedLineResponse.from(line), false);
    }

    /**
     * Changes the line's customer, text, quantity and price (AC5). A new customer must be invoiced
     * and not archived. The day never changes.
     */
    @Transactional
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public UnweighedLineResponse change(AuthenticatedUser user, UUID id, UnweighedLineValues values) {
        UnweighedLine line = lock(user, id);
        requireMayChange(user, line);
        if (!line.getCustomerId().equals(values.customerId())) {
            requireChoosable(user, customers.get(user, values.customerId()));
        }
        line.change(values, user.id(), Instant.now(clock));
        return UnweighedLineResponse.from(line);
    }

    /** Removes the line, so it no longer counts on the statement (AC5). The row stays, marked deleted. */
    @Transactional
    @PreAuthorize("hasAnyRole('GARDENER', 'ADMIN')")
    public void remove(AuthenticatedUser user, UUID id) {
        UnweighedLine line = lock(user, id);
        requireMayChange(user, line);
        line.delete(user.id(), Instant.now(clock));
    }

    /** The customer's lines in the period that are not deleted, in date order, for the monthly statement. */
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('ADMIN')")
    public List<UnweighedLineResponse> between(AuthenticatedUser admin, UUID customerId, LocalDate from, LocalDate to) {
        return lines.findCountingBetween(admin.organisationId(), customerId, from, to).stream()
                .map(UnweighedLineResponse::from)
                .toList();
    }

    private Optional<UnweighedLine> earlierWithKey(AuthenticatedUser user, UUID key, UnweighedLineValues values) {
        Objects.requireNonNull(key);
        lines.lockIdempotencyKey("unweighed-line:" + user.organisationId() + ":" + key);
        return lines.findByOrganisationIdAndIdempotencyKey(user.organisationId(), key)
                .map(found -> {
                    // A key is made for one entry: the same key for another customer is not a resend.
                    if (!found.getCustomerId().equals(values.customerId())) {
                        throw new ConflictException(KEY_USED_ELSEWHERE);
                    }
                    return found;
                });
    }

    /** The line, locked, so a change and a removal at the same time cannot pass each other (#166). */
    private UnweighedLine lock(AuthenticatedUser user, UUID id) {
        return lines.lockCounting(user.organisationId(), id)
                .orElseThrow(() -> new NotFoundException("Line without a weighing"));
    }

    /** Only an invoiced customer is on a monthly statement, and an archived one has left the choices. */
    private void requireChoosable(AuthenticatedUser user, CustomerResponse customer) {
        if (!customer.invoiced()) {
            throw new ConflictException(NOT_INVOICED);
        }
        customers.requireChoosable(user, customer.id());
    }

    /**
     * A gardener registers in Vejning on the days a weighing can be registered, today and yesterday.
     * An administrator registers on any day, also on the statement (AC8).
     */
    private void requireMayRegister(AuthenticatedUser user, UnweighedLineSource source, LocalDate lineDate) {
        if (isAdmin(user)) {
            return;
        }
        if (source != UnweighedLineSource.VEJNING) {
            throw new AccessDeniedException(STATEMENT_ONLY_ADMIN);
        }
        requireTodayOrYesterday(lineDate);
    }

    /** A gardener changes and removes the lines from Vejning dated today or yesterday (AC8). */
    private void requireMayChange(AuthenticatedUser user, UnweighedLine line) {
        if (isAdmin(user)) {
            return;
        }
        if (line.getSource() != UnweighedLineSource.VEJNING) {
            throw new AccessDeniedException(STATEMENT_ONLY_ADMIN);
        }
        requireTodayOrYesterday(line.getLineDate());
    }

    private void requireTodayOrYesterday(LocalDate day) {
        LocalDate today = LocalDate.now(clock);
        if (!day.equals(today) && !day.equals(today.minusDays(1))) {
            throw new AccessDeniedException(DAY_NOT_ALLOWED);
        }
    }

    private static boolean isAdmin(AuthenticatedUser user) {
        return user.roles().contains(Role.ADMIN);
    }
}
