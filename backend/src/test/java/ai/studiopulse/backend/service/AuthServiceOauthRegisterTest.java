package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.AuthDtos.AuthResponse;
import ai.studiopulse.backend.dto.AuthDtos.RegisterRequest;
import ai.studiopulse.backend.dto.ProjectDtos.ConnectChannelRequest;
import ai.studiopulse.backend.entity.RefreshToken;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.repository.RefreshTokenRepository;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.security.JwtService;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuthServiceOauthRegisterTest {

    @Test
    void registerWithGoogleOauthTokenConnectsYoutubeAndPrimaryWorkspace() {
        UserRepository userRepo = Mockito.mock(UserRepository.class);
        RefreshTokenRepository refreshRepo = Mockito.mock(RefreshTokenRepository.class);
        PasswordEncoder encoder = new BCryptPasswordEncoder();
        AuthenticationManager authManager = Mockito.mock(AuthenticationManager.class);
        AppProperties props = new AppProperties();
        props.getJwt().setSecret("test-jwt-secret-key-at-least-32-characters-long");
        props.getJwt().setExpirationMs(900000L);
        props.getJwt().setRefreshExpirationMs(604800000L);
        JwtService jwtService = new JwtService(props);

        YoutubePublishService youtubePublishService = Mockito.mock(YoutubePublishService.class);
        ProjectService projectService = Mockito.mock(ProjectService.class);
        YoutubeIngestionService ingestionService = Mockito.mock(YoutubeIngestionService.class);

        UUID userId = UUID.randomUUID();
        when(userRepo.existsByEmailIgnoreCase("oauthcreator@studiopulse.ai")).thenReturn(false);
        when(userRepo.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            if (u.getId() == null) u.setId(userId);
            if (u.getCreatedAt() == null) u.setCreatedAt(Instant.now());
            return u;
        });
        when(refreshRepo.save(any(RefreshToken.class))).thenAnswer(inv -> inv.getArgument(0));
        when(youtubePublishService.connectWithOauthToken(userId, "ya29.validToken", "cid", "csec"))
            .thenReturn(new YoutubePublishService.ConnectedOauthChannel(
                "UC999", "OAuth Creator Channel", "https://www.youtube.com/@oauthcreator"
            ));

        AuthService authService = new AuthService(userRepo, refreshRepo, encoder, jwtService, authManager, props);
        ReflectionTestUtils.setField(authService, "youtubePublishService", youtubePublishService);
        ReflectionTestUtils.setField(authService, "projectService", projectService);
        ReflectionTestUtils.setField(authService, "youtubeIngestionService", ingestionService);

        AuthResponse response = authService.register(new RegisterRequest(
            "OAuth Creator",
            "oauthcreator@studiopulse.ai",
            "StrongPass123!",
            null,
            "ya29.validToken",
            "cid",
            "csec"
        ));

        assertThat(response.token()).isNotBlank();
        assertThat(response.user().youtubeChannelUrl()).isEqualTo("https://www.youtube.com/@oauthcreator");
        assertThat(response.user().onboardingCompleted()).isFalse();

        verify(youtubePublishService).connectWithOauthToken(userId, "ya29.validToken", "cid", "csec");
        verify(projectService).connectOrUpdatePrimaryChannel(
            any(ConnectChannelRequest.class),
            eq("https://www.youtube.com/@oauthcreator"),
            eq("OAuth Creator Channel"),
            eq(userId)
        );
    }
}
