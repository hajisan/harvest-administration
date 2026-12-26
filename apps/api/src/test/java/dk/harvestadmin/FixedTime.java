package dk.harvestadmin;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * The time the {@link TestClock} shows during every test in the annotated class and its nested
 * classes, e.g. {@code @FixedTime("2030-07-31T08:00:00Z")} for "today" in a test about closed days.
 * The class must import {@link TestClock}.
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.TYPE)
public @interface FixedTime {

    /** An instant as {@link java.time.Instant#parse} reads it. */
    String value();
}
