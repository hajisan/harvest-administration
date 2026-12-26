package dk.harvestadmin.auth;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Talks to the running API the way the web app in a browser does: keeps the cookies it is given
 * and sends them back. Cookies are handled by hand because the session cookie is {@code Secure},
 * and Java's cookie manager would not send it over the plain HTTP the tests use.
 */
public class BrowserSession {

    public static final String CSRF_COOKIE = "XSRF-TOKEN";
    public static final String CSRF_HEADER = "X-XSRF-TOKEN";
    public static final String SESSION_COOKIE = SecurityConfig.SESSION_COOKIE;

    private final HttpClient client = HttpClient.newHttpClient();
    private final Map<String, String> cookies = new LinkedHashMap<>();
    private final int port;
    private String registeredBy;

    public BrowserSession(int port) {
        this.port = port;
    }

    public HttpResponse<String> get(String path) throws Exception {
        return send(request(path).GET());
    }

    /** A POST with the CSRF token from the cookie in the header, as the web app sends it. */
    public HttpResponse<String> post(String path, String json) throws Exception {
        return postWithCsrfHeader(path, json, cookie(CSRF_COOKIE));
    }

    /** A POST with the given CSRF header value, or none if {@code csrfToken} is null. */
    public HttpResponse<String> postWithCsrfHeader(String path, String json, String csrfToken) throws Exception {
        HttpRequest.Builder builder = request(path)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json));
        if (csrfToken != null) {
            builder.header(CSRF_HEADER, csrfToken);
        }
        return send(builder);
    }

    /** A PUT with the CSRF token from the cookie in the header, as the web app sends it. */
    public HttpResponse<String> put(String path, String json) throws Exception {
        return send(request(path)
                .header("Content-Type", "application/json")
                .header(CSRF_HEADER, cookie(CSRF_COOKIE))
                .PUT(HttpRequest.BodyPublishers.ofString(json)));
    }

    /** A PUT with the given CSRF token in the header, or none if it is {@code null}. */
    public HttpResponse<String> putWithCsrfHeader(String path, String json, String csrfToken) throws Exception {
        HttpRequest.Builder builder = request(path)
                .header("Content-Type", "application/json")
                .PUT(HttpRequest.BodyPublishers.ofString(json));
        if (csrfToken != null) {
            builder.header(CSRF_HEADER, csrfToken);
        }
        return send(builder);
    }

    /** A PATCH with the CSRF token from the cookie in the header, as the web app sends it. */
    public HttpResponse<String> patch(String path, String json) throws Exception {
        return patchWithCsrfHeader(path, json, cookie(CSRF_COOKIE));
    }

    /** A PATCH with the given CSRF token in the header, or none if it is {@code null}. */
    public HttpResponse<String> patchWithCsrfHeader(String path, String json, String csrfToken) throws Exception {
        HttpRequest.Builder builder = request(path)
                .header("Content-Type", "application/json")
                .method("PATCH", HttpRequest.BodyPublishers.ofString(json));
        if (csrfToken != null) {
            builder.header(CSRF_HEADER, csrfToken);
        }
        return send(builder);
    }

    /** A DELETE with the CSRF token from the cookie in the header, as the web app sends it. */
    public HttpResponse<String> delete(String path) throws Exception {
        return send(request(path).header(CSRF_HEADER, cookie(CSRF_COOKIE)).DELETE());
    }

    /** Fetches the CSRF cookie and logs in. */
    public HttpResponse<String> login(String email, String password) throws Exception {
        get("/api/v1/auth/me");
        return post("/api/v1/auth/login", loginJson(email, password));
    }

    public static String loginJson(String email, String password) {
        return "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}";
    }

    /** Who the next requests are sent for, as the offline queue says it, or {@code null} for no header. */
    public void setRegisteredBy(Object userId) {
        registeredBy = userId == null ? null : userId.toString();
    }

    public String cookie(String name) {
        return cookies.get(name);
    }

    public void setCookie(String name, String value) {
        cookies.put(name, value);
    }

    private HttpRequest.Builder request(String path) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
        if (!cookies.isEmpty()) {
            builder.header("Cookie", cookies.entrySet().stream()
                    .map(cookie -> cookie.getKey() + "=" + cookie.getValue())
                    .collect(Collectors.joining("; ")));
        }
        if (registeredBy != null) {
            builder.header("X-Registered-By", registeredBy);
        }
        return builder;
    }

    private HttpResponse<String> send(HttpRequest.Builder builder) throws Exception {
        HttpResponse<String> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        response.headers().allValues("Set-Cookie").forEach(this::storeCookie);
        return response;
    }

    private void storeCookie(String header) {
        String[] nameValue = header.split(";", 2)[0].split("=", 2);
        String name = nameValue[0].strip();
        String value = nameValue.length > 1 ? nameValue[1].strip() : "";
        boolean deleted = value.isEmpty() || header.toLowerCase().contains("max-age=0");
        if (deleted) {
            cookies.remove(name);
        } else {
            cookies.put(name, value);
        }
    }
}
