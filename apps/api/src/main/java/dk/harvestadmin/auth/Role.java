package dk.harvestadmin.auth;

/**
 * What a user may do (ADR-0006). A user can hold several roles, and their permissions add up.
 */
public enum Role {
    GARDENER,
    KITCHEN,
    ADMIN;

    /** The authority name Spring Security checks in {@code hasRole(...)}. */
    public String authority() {
        return "ROLE_" + name();
    }
}
