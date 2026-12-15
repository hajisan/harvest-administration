package dk.harvestadmin;

import dk.harvestadmin.auth.AdminPasswordRecoveryRunner;
import dk.harvestadmin.spreadsheetimport.SpreadsheetImportRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class ApiApplication {

    /**
     * Starts the API. With {@code --recover-admin=<e-mail>} it instead runs the operator's password
     * recovery (#85), and with {@code --import-spreadsheet=<settings file>} the import of the farm's
     * spreadsheet (US-IM-01), without a web server, and exits with the command's exit code.
     */
    public static void main(String[] args) {
        SpringApplication application = new SpringApplication(ApiApplication.class);
        if (AdminPasswordRecoveryRunner.isRequested(args) || SpreadsheetImportRunner.isRequested(args)) {
            application.setWebApplicationType(WebApplicationType.NONE);
            System.exit(SpringApplication.exit(application.run(args)));
        }
        application.run(args);
    }

}
