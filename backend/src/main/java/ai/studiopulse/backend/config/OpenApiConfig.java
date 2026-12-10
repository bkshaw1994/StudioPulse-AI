package ai.studiopulse.backend.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    public static final String BEARER_AUTH_SCHEME = "bearerAuth";

    @Bean
    public OpenAPI studioPulseOpenApi() {
        return new OpenAPI()
            .info(new Info()
                .title("StudioPulse AI API")
                .version("1.0.0")
                .description(
                    "Creator Content & SEO Workspace REST and SSE API powered by Spring Boot, PostgreSQL, and Google Gemini."
                ))
            .addSecurityItem(new SecurityRequirement().addList(BEARER_AUTH_SCHEME))
            .components(new Components().addSecuritySchemes(
                BEARER_AUTH_SCHEME,
                new SecurityScheme()
                    .name(BEARER_AUTH_SCHEME)
                    .type(SecurityScheme.Type.HTTP)
                    .scheme("bearer")
                    .bearerFormat("JWT")
                    .description("Paste the JWT returned by /api/auth/login or /api/auth/register")
            ));
    }
}
