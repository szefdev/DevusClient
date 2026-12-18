package studio.devus.client.presence;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;

/**
 * Devus Client Fabric Mod presence client:
 * - Announces when a player is playing on Devus Client (POST /api/v1/presence/devus-client)
 * - Fetches online Devus Client players so devus_badge.png renders next to their nickname
 *   in Nametags, Tab List, and Chat.
 */
public final class DevusPresenceClient {
    public static final String BADGE_TEXTURE = "devus-client:textures/gui/devus_badge.png";

    private final String apiBaseUrl;
    private final HttpClient httpClient;

    public DevusPresenceClient(String apiBaseUrl) {
        this.apiBaseUrl = apiBaseUrl;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public CompletableFuture<String> fetchOnlineDevusPlayers() {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(apiBaseUrl + "/api/v1/presence/devus-client"))
                .timeout(Duration.ofSeconds(5))
                .header("Accept", "application/json")
                .GET()
                .build();

        return httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .thenApply(resp -> {
                    if (resp.statusCode() != 200) {
                        throw new IllegalStateException("Devus presence error: HTTP " + resp.statusCode());
                    }
                    return resp.body();
                });
    }

    public CompletableFuture<Void> updatePresence(String minecraftUuid, String minecraftNick, boolean playing) {
        String normalizedUuid = minecraftUuid.replace("-", "").toLowerCase();
        String json = String.format(
                "{\"minecraftUuid\":\"%s\",\"minecraftNick\":\"%s\",\"playing\":%s}",
                normalizedUuid,
                minecraftNick.replace("\"", ""),
                playing
        );
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(apiBaseUrl + "/api/v1/presence/devus-client"))
                .timeout(Duration.ofSeconds(5))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();

        return httpClient.sendAsync(request, HttpResponse.BodyHandlers.discarding())
                .thenAccept(resp -> {});
    }
}
