package dk.harvestadmin.crops;

/** Another crop, category or plant family in the organisation already has this name (409). */
class NameTakenException extends RuntimeException {

    NameTakenException(String message) {
        super(message);
    }
}
