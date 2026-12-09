package dk.harvestadmin.containers;

/** Another container in the organisation already has this name, regardless of letter case. */
class ContainerNameTakenException extends RuntimeException {

    ContainerNameTakenException() {
        super("A container with this name already exists");
    }
}
