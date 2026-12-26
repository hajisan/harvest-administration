package dk.harvestadmin.containers;

/**
 * The fixed set of icons a container can have. The web app draws each key; a container with its
 * own name and tare (e.g. a half crate) reuses one of these icons.
 */
public enum ContainerIcon {
    CRATE,
    LOW_CRATE,
    BUCKET,
    TUB,
    BAG
}
