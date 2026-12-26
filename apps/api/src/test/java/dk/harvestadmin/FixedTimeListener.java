package dk.harvestadmin;

import java.time.Instant;
import org.springframework.core.Ordered;
import org.springframework.test.context.TestContext;
import org.springframework.test.context.TestContextAnnotationUtils;
import org.springframework.test.context.TestExecutionListener;

/**
 * Sets the {@link TestClock} before every test: fixed at the class's {@link FixedTime}, or running
 * like the real clock when the class has none. Registered in {@code META-INF/spring.factories}, so
 * it runs for every Spring test before the test's own {@code @BeforeEach} methods.
 */
public class FixedTimeListener implements TestExecutionListener, Ordered {

    @Override
    public void beforeTestMethod(TestContext testContext) {
        FixedTime fixedTime =
                TestContextAnnotationUtils.findMergedAnnotation(testContext.getTestClass(), FixedTime.class);
        TestClock clock = testContext
                .getApplicationContext()
                .getBeanProvider(TestClock.class)
                .getIfAvailable();
        if (clock == null) {
            if (fixedTime != null) {
                throw new IllegalStateException(
                        testContext.getTestClass().getName() + " has @FixedTime but does not import TestClock");
            }
            return;
        }
        if (fixedTime == null) {
            clock.runFree();
        } else {
            clock.fixAt(Instant.parse(fixedTime.value()));
        }
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
