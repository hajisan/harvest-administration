package dk.harvestadmin.organisation;

import dk.harvestadmin.auth.AuthenticatedUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The logged-in user's own farm (US-MD-05). There is no id in the path: a user only ever sees the
 * organisation they belong to.
 */
@RestController
@RequestMapping("/api/v1/organisation")
@Tag(name = "Organisation")
@ApiResponse(responseCode = "401", description = "Not logged in.", content = @Content)
class OrganisationController {

    private final OrganisationService service;

    OrganisationController(OrganisationService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "The user's own farm with its name and organic certification number")
    @ApiResponse(responseCode = "403", description = "The user has no role yet.", content = @Content)
    OrganisationResponse own(@AuthenticationPrincipal AuthenticatedUser user) {
        return service.own(user);
    }

    @PutMapping("/organic-cert-number")
    @Operation(summary = "Enter, change or remove the farm's organic certification number")
    @ApiResponse(responseCode = "200", description = "Changed.")
    @ApiResponse(
            responseCode = "400",
            description = "The number is too long.",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "403",
            description = "Not an administrator, or the CSRF token is missing.",
            content = @Content)
    OrganisationResponse changeOrganicCertNumber(
            @AuthenticationPrincipal AuthenticatedUser admin, @Valid @RequestBody OrganicCertNumberRequest request) {
        return service.changeOrganicCertNumber(admin, request.organicCertNumber());
    }
}
