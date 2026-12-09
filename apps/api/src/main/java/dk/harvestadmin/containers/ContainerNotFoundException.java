package dk.harvestadmin.containers;

/**
 * No container with this id in the user's organisation. Containers in other organisations get the
 * same answer, so their existence is not revealed (ADR-0005).
 */
class ContainerNotFoundException extends RuntimeException {

    ContainerNotFoundException() {
        super("Container not found");
    }
}
