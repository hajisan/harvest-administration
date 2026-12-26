package dk.harvestadmin.common;

/**
 * No record with this id in the user's organisation, answered with 404. Records in other
 * organisations get the same answer, so their existence is not revealed (ADR-0005).
 */
public class NotFoundException extends RuntimeException {

    /** @param what the kind of record, e.g. "Crop", which gives the message "Crop not found" */
    public NotFoundException(String what) {
        super(what + " not found");
    }
}
