package studio.devus.client.cosmetics;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;

/**
 * Devus Fabric Mod client-side listener that verifies and hydrates Microsoft/Minecraft
 * account-bound cosmetics directly from Devus API v1 upon session initialization.
 */
public final class DevusCosmeticsSyncListener {
    private final String apiBaseUrl;
    private final HttpClient httpClient;

    public DevusCosmeticsSyncListener(String apiBaseUrl) {
        this.apiBaseUrl = apiBaseUrl;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public CompletableFuture<String> fetchAccountCosmeticsByUuid(String minecraftUuid) {
        String normalizedUuid = minecraftUuid.replace("-", "").toLowerCase();
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(apiBaseUrl + "/api/v1/cosmetics/account/" + normalizedUuid))
                .timeout(Duration.ofSeconds(5))
                .header("Accept", "application/json")
                .GET()
                .build();

        return httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .thenApply(resp -> {
                    if (resp.statusCode() != 200) {
                        throw new IllegalStateException("Devus API sync error: HTTP " + resp.statusCode());
                    }
                    return resp.body();
                });
    }
}
