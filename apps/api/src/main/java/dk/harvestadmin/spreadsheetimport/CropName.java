package dk.harvestadmin.spreadsheetimport;

/**
 * A crop name from the spreadsheet split into name and variety at the first comma, so "Kale, Red
 * Russian" is the crop "Kale" with the variety "Red Russian" (D7 in docs/design/data-model.md).
 * Without a comma there is no variety.
 *
 * @param variety the variety, or {@code null} if there is none
 */
record CropName(String name, String variety) {

    static CropName of(String sheetName) {
        int comma = sheetName.indexOf(',');
        if (comma < 0) {
            return new CropName(sheetName.strip(), null);
        }
        String variety = sheetName.substring(comma + 1).strip();
        return new CropName(sheetName.substring(0, comma).strip(), variety.isEmpty() ? null : variety);
    }
}
