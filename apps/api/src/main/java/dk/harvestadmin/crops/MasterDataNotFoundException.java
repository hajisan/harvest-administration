package dk.harvestadmin.crops;

/**
 * No crop, category, plant family or container with this id in the user's organisation. Records
 * in other organisations get the same answer, so their existence is not revealed (ADR-0005).
 */
class MasterDataNotFoundException extends RuntimeException {

    MasterDataNotFoundException(String what) {
        super(what + " not found");
    }
}
