package ai.studiopulse.backend.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

@Getter
@Setter
@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private Jwt jwt = new Jwt();
    private Encryption encryption = new Encryption();
    private Cors cors = new Cors();
    private Cache cache = new Cache();
    private Quota quota = new Quota();
    private Gemini gemini = new Gemini();
    private YoutubeOauth youtubeOauth = new YoutubeOauth();
    private InstagramOauth instagramOauth = new InstagramOauth();
    private Security security = new Security();
    private Supabase supabase = new Supabase();

    @Getter
    @Setter
    public static class Jwt {
        private String secret;
        private long expirationMs = 900_000L;
        private long refreshExpirationMs = 604_800_000L;
    }

    @Getter
    @Setter
    public static class Encryption {
        private String masterKey;
    }

    @Getter
    @Setter
    public static class Cors {
        private List<String> allowedOrigins = List.of("http://localhost:3000", "http://127.0.0.1:3000");
    }

    @Getter
    @Setter
    public static class Cache {
        private boolean enabled = true;
        private long ttlHours = 24;
    }

    @Getter
    @Setter
    public static class Quota {
        private int dailyFreeRuns = 10;
    }

    @Getter
    @Setter
    public static class Gemini {
        private String apiKey;
        private String primaryModel = "gemini-4-hydrogen";
        private String fastModel = "gemini-3.5-flash-lite";
        private int timeoutMs = 180_000;
        private int maxInputChars = 60_000;
    }

    @Getter
    @Setter
    public static class YoutubeOauth {
        private String clientId;
        private String clientSecret;
        private String redirectUri = "http://localhost:8080/api/youtube/oauth/callback";
        private String frontendUrl = "http://localhost:3000";
    }

    @Getter
    @Setter
    public static class InstagramOauth {
        private String appId;
        private String appSecret;
        private String configId = "2255617182006059";
        private String redirectUri = "http://localhost:8080/api/instagram/oauth/callback";
        private String frontendUrl = "http://localhost:3000";
    }

    @Getter
    @Setter
    public static class Security {
        private boolean swaggerEnabled = true;
        private boolean rateLimitEnabled = true;
        private int userRateLimitPerMinute = 180;
        private int aiRateLimitPerMinute = 45;
        private int authRateLimitPerMinute = 30;
    }

    @Getter
    @Setter
    public static class Supabase {
        private boolean enabled = true;
        private String url;
        private String secretKey;
    }
}
