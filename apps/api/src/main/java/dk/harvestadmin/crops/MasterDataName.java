package dk.harvestadmin.crops;

import dk.harvestadmin.common.InvalidValueException;

/** The name rule shared by categories and plant families. */
final class MasterDataName {

    static final int MAX_LENGTH = 40;

    private MasterDataName() {}

    /** The name as it is stored, or an exception if it is missing or too long. */
    static String valid(String name, String what) {
        String stripped = name == null ? "" : name.strip();
        if (stripped.isEmpty() || stripped.length() > MAX_LENGTH) {
            throw new InvalidValueException(what + " needs a name of 1 to " + MAX_LENGTH + " characters");
        }
        return stripped;
    }
}
