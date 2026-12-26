package dk.harvestadmin;

import static org.assertj.core.api.Assertions.assertThat;

import dk.harvestadmin.auth.AppUser;
import dk.harvestadmin.auth.AuthenticatedUser;
import dk.harvestadmin.auth.TestUsers;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Runs two changes that overlap, step by step, so a test of a row lock fails every time without the
 * lock instead of only when the timing is unlucky (#91, #166). Not a Spring bean, because a test
 * class with an import of its own gets a Spring context of its own (#141).
 */
public class OverlappingChanges {

    private static final int TIMEOUT_SECONDS = 30;

    private final TransactionTemplate transaction;
    private final JdbcClient jdbc;

    public OverlappingChanges(TransactionTemplate transaction, JdbcClient jdbc) {
        this.transaction = transaction;
        this.jdbc = jdbc;
    }

    /**
     * Makes the first change in a transaction that stays open until the second change has either
     * finished or is waiting for a lock in PostgreSQL. Then the first commits, and the second's
     * result is returned. The first change must succeed. Each change has a thread of its own, so
     * the first calls a service directly with {@link #signedIn}. The second can also be a request.
     */
    public <T> T whileOpen(Runnable firstChange, Callable<T> secondChange) throws Exception {
        CountDownLatch firstChanged = new CountDownLatch(1);
        CountDownLatch commitFirst = new CountDownLatch(1);
        ExecutorService threads = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = threads.submit(() -> transaction.executeWithoutResult(status -> {
                try {
                    firstChange.run();
                } finally {
                    firstChanged.countDown();
                }
                await(commitFirst);
            }));
            assertThat(firstChanged.await(TIMEOUT_SECONDS, TimeUnit.SECONDS)).as("first change made").isTrue();

            Future<T> second = threads.submit(secondChange);
            waitUntilDoneOrWaitingForALock(second);
            commitFirst.countDown();

            first.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
            return second.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
        } finally {
            threads.shutdownNow();
        }
    }

    /**
     * Signs the user in on the current thread for {@code @PreAuthorize}, as a request would, and
     * returns them. Only for use inside a change given to {@link #whileOpen}.
     */
    public static AuthenticatedUser signedIn(AppUser user) {
        AuthenticatedUser authenticated = TestUsers.authenticated(user);
        SecurityContextHolder.getContext()
                .setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                        authenticated, null, authenticated.getAuthorities()));
        return authenticated;
    }

    private void waitUntilDoneOrWaitingForALock(Future<?> change) throws InterruptedException {
        Instant deadline = Instant.now().plus(Duration.ofSeconds(TIMEOUT_SECONDS));
        while (!change.isDone() && !aSessionIsWaitingForALock()) {
            assertThat(Instant.now()).as("second change finished or waited for a lock").isBefore(deadline);
            Thread.sleep(10);
        }
    }

    private boolean aSessionIsWaitingForALock() {
        return jdbc.sql("SELECT count(*) > 0 FROM pg_stat_activity"
                        + " WHERE datname = current_database() AND wait_event_type = 'Lock'")
                .query(Boolean.class)
                .single();
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await(TIMEOUT_SECONDS, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
