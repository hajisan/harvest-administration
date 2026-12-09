package dk.harvestadmin;

import dk.harvestadmin.auth.AdminPasswordRecoveryRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class ApiApplication {

    /**
     * Starts the API. With {@code --recover-admin=<e-mail>} it instead runs the operator's password
     * recovery without a web server and exits with its exit code (#85).
     */
    public static void main(String[] args) {
        SpringApplication application = new SpringApplication(ApiApplication.class);
        if (AdminPasswordRecoveryRunner.isRequested(args)) {
            application.setWebApplicationType(WebApplicationType.NONE);
            System.exit(SpringApplication.exit(application.run(args)));
        }
        application.run(args);
    }

}
