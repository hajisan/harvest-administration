package dk.harvestadmin;

import dk.harvestadmin.auth.BrowserSession;
import java.net.http.HttpResponse;

/** Sends a request whose method is only known when the test runs, as for the endpoints found in Spring. */
final class ApiRequests {

    private ApiRequests() {}

    static HttpResponse<String> send(BrowserSession browser, String method, String url, String body) throws Exception {
        return switch (method) {
            case "GET" -> browser.get(url);
            case "POST" -> browser.post(url, body);
            case "PUT" -> browser.put(url, body);
            case "PATCH" -> browser.patch(url, body);
            case "DELETE" -> browser.delete(url);
            default -> throw new IllegalArgumentException("Unknown method " + method);
        };
    }
}
