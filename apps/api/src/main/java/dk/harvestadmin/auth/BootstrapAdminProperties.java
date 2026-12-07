package dk.harvestadmin.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.StringUtils;

/**
 * The first organisation and administrator, created on start-up while no users exist. Set from
 * the environment ({@code BOOTSTRAP_ADMIN_EMAIL} etc.) and left empty once the first admin exists.
 */
@ConfigurationProperties(prefix = "harvest.bootstrap")
record BootstrapAdminProperties(String organisationName, String adminName, String adminEmail, String adminPassword) {

    boolean isComplete() {
        return StringUtils.hasText(organisationName)
                && StringUtils.hasText(adminName)
                && StringUtils.hasText(adminEmail)
                && StringUtils.hasText(adminPassword);
    }

    /** Keeps the password out of logs. */
    @Override
    public String toString() {
        return "BootstrapAdminProperties[organisationName=" + organisationName + ", adminName=" + adminName
                + ", adminEmail=" + adminEmail + ", adminPassword=***]";
    }
}
