package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.config.SchemaMigrationService;
import ai.studiopulse.backend.dto.GenerationDtos.ChapterItemDto;
import ai.studiopulse.backend.dto.GenerationDtos.GenerationRunResponse;
import ai.studiopulse.backend.dto.ProjectDtos.ConnectChannelRequest;
import ai.studiopulse.backend.dto.ProjectDtos.CreateProjectRequest;
import ai.studiopulse.backend.dto.ProjectDtos.DashboardStatsResponse;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.dto.ProjectDtos.UpdateProjectRequest;
import ai.studiopulse.backend.dto.SettingsDtos.ApiKeyStatusResponse;
import ai.studiopulse.backend.dto.SettingsDtos.SaveApiKeyRequest;
import ai.studiopulse.backend.entity.GenerationRun;
import ai.studiopulse.backend.entity.GenerationRunType;
import ai.studiopulse.backend.entity.SourceType;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.entity.WorkspaceProject;
import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.GenerationRunRepository;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.repository.WorkspaceProjectRepository;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.security.JwtService;
import ai.studiopulse.backend.service.AiJobService.AiJobStatusResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CoreServicesCoverageTest {

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Test
    @SuppressWarnings("unchecked")
    void aiCacheServiceCoversHitMissDisabledAndRedisExceptions() {
        AppProperties props = new AppProperties();
        props.getCache().setEnabled(true);
        props.getCache().setTtlHours(12);

        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> ops = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(ops);

        AiCacheService cache = new AiCacheService(redis, props);
        UUID userId = UUID.randomUUID();
        String key1 = cache.computeHash(userId, "  Hello   World ", "text", "Gemini-4", "Hype");
        String key2 = cache.computeHash(userId, "Hello World", "TEXT", "gemini-4", "hype");
        assertThat(key1).isEqualTo(key2).hasSize(64);
        assertThat(cache.computeHash(UUID.randomUUID(), "Hello World", "TEXT", "gemini-4", "hype"))
            .isNotEqualTo(key1);
        assertThat(cache.computeHash(userId, null, null, null, null)).hasSize(64);

        when(ops.get("studiopulse:ai:cache:" + key1)).thenReturn("{\"ok\":true}");
        assertThat(cache.getCachedResponse(key1)).contains("{\"ok\":true}");
        cache.cacheResponse(key1, "{\"ok\":true}");
        verify(ops).set("studiopulse:ai:cache:" + key1, "{\"ok\":true}", Duration.ofHours(12));

        when(ops.get(anyString())).thenThrow(new RuntimeException("redis down"));
        Mockito.doThrow(new RuntimeException("redis write down")).when(ops).set(anyString(), anyString(), any());
        assertThat(cache.getCachedResponse(key1)).isEmpty();
        cache.cacheResponse(key1, "{\"ok\":true}");

        props.getCache().setEnabled(false);
        assertThat(cache.getCachedResponse(key1)).isEmpty();
        assertThat(cache.getCachedResponse(null)).isEmpty();
        cache.cacheResponse(null, null);
    }

    @Test
    @SuppressWarnings("unchecked")
    void aiJobServiceCoversRedisHitFallbackAndOwnershipChecks() throws Exception {
        UUID ownerId = UUID.randomUUID();
        UUID otherUser = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        String jobId = "job-123";

        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> ops = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(ops);

        AiJobService service = new AiJobService(redis, objectMapper);
        AiJobStatusResponse job = new AiJobStatusResponse(
            jobId, ownerId, projectId, "DONE", "DONE", null, null, Instant.now()
        );
        service.save(job);

        when(ops.get("studiopulse:ai:job:" + jobId)).thenReturn(objectMapper.writeValueAsString(job));
        assertThat(service.getOwnedJob(jobId, ownerId).status()).isEqualTo("DONE");

        // Fallback to local map when Redis returns corrupt JSON or throws
        when(ops.get("studiopulse:ai:job:" + jobId)).thenReturn("{bad-json");
        assertThat(service.getOwnedJob(jobId, ownerId).jobId()).isEqualTo(jobId);

        when(ops.get("studiopulse:ai:job:" + jobId)).thenThrow(new RuntimeException("redis offline"));
        assertThat(service.getOwnedJob(jobId, ownerId).jobId()).isEqualTo(jobId);

        assertThatThrownBy(() -> service.getOwnedJob(jobId, otherUser))
            .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.getOwnedJob("missing-job", ownerId))
            .isInstanceOf(ResourceNotFoundException.class);

        // Local store caps memory growth cleanly past MAX_LOCAL_JOBS
        AiJobService localOnly = new AiJobService(null, objectMapper);
        for (int i = 0; i < 510; i++) {
            localOnly.save(new AiJobStatusResponse(
                "cap-" + i, ownerId, projectId, "DONE", "DONE", null, null, Instant.now()
            ));
        }
        assertThat(localOnly.getOwnedJob("cap-509", ownerId).jobId()).isEqualTo("cap-509");
    }

    @Test
    void settingsServiceCoversByokFallbackQuotaResetAndMissingKey() {
        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("studiopulse-test-aes-master-key-32chars");
        props.getGemini().setApiKey("server-fallback-key");
        props.getQuota().setDailyFreeRuns(10);

        ApiKeyEncryptionService enc = new ApiKeyEncryptionService(props);
        UserRepository userRepo = mock(UserRepository.class);
        SettingsService settings = new SettingsService(userRepo, enc, props);

        UUID userId = UUID.randomUUID();
        User user = User.builder()
            .id(userId)
            .email("creator@test.dev")
            .fullName("Creator")
            .passwordHash("hash")
            .dailyFreeRunsUsed(4)
            .quotaResetDate(LocalDate.now(ZoneOffset.UTC).minusDays(1))
            .build();

        when(userRepo.findById(userId)).thenReturn(Optional.of(user));
        when(userRepo.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        // Yesterday's quota resets cleanly in status & execution
        ApiKeyStatusResponse initial = settings.getApiKeyStatus(userId);
        assertThat(initial.hasByokKey()).isFalse();
        assertThat(initial.dailyFreeRunsUsed()).isZero();
        assertThat(initial.serverFallbackAvailable()).isTrue();

        var resolvedFallback = settings.resolveKeyForExecution(userId, true);
        assertThat(resolvedFallback.apiKey()).isEqualTo("server-fallback-key");
        assertThat(resolvedFallback.usingByok()).isFalse();
        assertThat(user.getDailyFreeRunsUsed()).isEqualTo(1);

        // Exhausting daily free quota blocks further fallback AI calls until BYOK key is saved
        user.setDailyFreeRunsUsed(10);
        assertThatThrownBy(() -> settings.resolveKeyForExecution(userId, true))
            .isInstanceOf(AiServiceException.class)
            .hasMessageContaining("Daily free AI quota");
        user.setDailyFreeRunsUsed(1);

        // Save BYOK and resolve it instead of fallback
        ApiKeyStatusResponse savedStatus = settings.saveApiKey(userId, new SaveApiKeyRequest("AIzaUserPersonalKey9988"));
        assertThat(savedStatus.hasByokKey()).isTrue();
        assertThat(savedStatus.maskedKey()).isEqualTo("...9988");

        var resolvedByok = settings.resolveKeyForExecution(userId, true);
        assertThat(resolvedByok.apiKey()).isEqualTo("AIzaUserPersonalKey9988");
        assertThat(resolvedByok.usingByok()).isTrue();

        // Delete BYOK and verify error when server fallback is blank/placeholder
        settings.deleteApiKey(userId);
        props.getGemini().setApiKey("your-gemini-api-key-here");
        assertThat(settings.isServerFallbackAvailable()).isFalse();
        assertThatThrownBy(() -> settings.resolveKeyForExecution(userId, false))
            .isInstanceOf(AiServiceException.class)
            .hasMessageContaining("No personal BYOK key");

        assertThatThrownBy(() -> settings.getApiKeyStatus(UUID.randomUUID()))
            .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void projectServiceCoversCrudChannelStatsRunsAndErrors() {
        WorkspaceProjectRepository projectRepo = mock(WorkspaceProjectRepository.class);
        GenerationRunRepository runRepo = mock(GenerationRunRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        ProjectService projectService = new ProjectService(projectRepo, runRepo, userRepo, objectMapper);

        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID runId = UUID.randomUUID();
        User owner = User.builder().id(userId).email("p@test.dev").fullName("Owner").passwordHash("pw").build();

        WorkspaceProject existing = WorkspaceProject.builder()
            .id(projectId)
            .user(owner)
            .title("My Channel")
            .sourceType(SourceType.CHANNEL_AUDIT)
            .youtubeUrl("https://www.youtube.com/@bkshaw1994")
            .defaultTone("Energetic")
            .defaultAudience("Gamers")
            .build();

        when(userRepo.findById(userId)).thenReturn(Optional.of(owner));
        when(projectRepo.findAllByUserIdOrderByUpdatedAtDesc(userId)).thenReturn(List.of(existing));
        when(projectRepo.findByIdAndUserId(projectId, userId)).thenReturn(Optional.of(existing));
        when(projectRepo.save(any(WorkspaceProject.class))).thenAnswer(inv -> {
            WorkspaceProject p = inv.getArgument(0);
            if (p.getId() == null) p.setId(projectId);
            return p;
        });

        assertThat(projectService.getPrimaryChannelWorkspace(userId).title()).isEqualTo("My Channel");
        ProjectResponse reconnected = projectService.connectOrUpdatePrimaryChannel(
            new ConnectChannelRequest("https://youtube.com/@bkshaw1994", "Notes", "Crisp", "FPS"),
            "https://www.youtube.com/@bkshaw1994",
            "@bkshaw1994",
            userId
        );
        assertThat(reconnected.title()).isEqualTo("@bkshaw1994");
        assertThat(reconnected.defaultTone()).isEqualTo("Crisp");

        ProjectResponse created = projectService.createProject(
            new CreateProjectRequest("New Video", "Desc", null, null, null, null),
            userId
        );
        assertThat(created.title()).isEqualTo("New Video");

        ProjectResponse updated = projectService.updateProject(
            projectId,
            new UpdateProjectRequest("Updated", "New Desc", SourceType.TEXT, "https://youtu.be/abc", "Punchy", "Devs"),
            userId
        );
        assertThat(updated.title()).isEqualTo("Updated");
        assertThat(projectService.listProjects(userId)).hasSize(1);
        assertThat(projectService.getProject(projectId, userId).id()).isEqualTo(projectId);

        when(projectRepo.countByUserId(userId)).thenReturn(2L);
        when(runRepo.countByUserId(userId)).thenReturn(4L);
        when(runRepo.sumTotalTokensByUserId(userId)).thenReturn(1200L);
        when(runRepo.sumEstimatedCostByUserId(userId)).thenReturn(new BigDecimal("0.012500"));
        when(runRepo.countByUserIdAndCacheHitTrue(userId)).thenReturn(1L);
        DashboardStatsResponse stats = projectService.getDashboardStats(userId);
        assertThat(stats.cacheHitRatePercent()).isEqualTo(25.0);

        GenerationRun run = GenerationRun.builder()
            .id(runId)
            .project(existing)
            .user(owner)
            .runType(GenerationRunType.PUBLISHING_KIT)
            .inputPayload("raw")
            .modelUsed("gemini-4-hydrogen")
            .tone("Crisp")
            .outputJson("{bad-json")
            .promptTokens(null)
            .outputTokens(null)
            .cacheHit(false)
            .build();
        when(runRepo.findAllByProjectIdAndUserIdOrderByCreatedAtDesc(projectId, userId)).thenReturn(List.of(run));
        when(runRepo.findByIdAndUserId(runId, userId)).thenReturn(Optional.of(run));

        List<GenerationRunResponse> runs = projectService.listProjectRuns(projectId, userId);
        assertThat(runs).hasSize(1);
        assertThat(runs.get(0).publishingKit()).isNull();
        assertThat(projectService.parseRunPayload(" ", runId)).isNull();

        projectService.deleteRun(runId, userId);
        verify(runRepo).delete(run);
        projectService.deleteProject(projectId, userId);
        verify(projectRepo).delete(existing);
    }

    @Test
    void jwtServiceAndEncryptionAndChapterValidatorCoverEdgeCases() {
        AppProperties props = new AppProperties();
        props.getJwt().setSecret("short-secret");
        props.getJwt().setExpirationMs(60_000L);
        JwtService jwtService = new JwtService(props);

        User user = User.builder()
            .id(UUID.randomUUID())
            .email("jwt@test.dev")
            .fullName("JWT Tester")
            .passwordHash("pw")
            .build();
        CustomUserDetails details = new CustomUserDetails(user);
        String token = jwtService.generateToken(details);
        assertThat(jwtService.extractEmail(token)).isEqualTo("jwt@test.dev");
        assertThat(jwtService.extractUserId(token)).isEqualTo(user.getId());
        assertThat(jwtService.isTokenValid(token, details)).isTrue();
        assertThat(jwtService.isTokenValid("tampered.token.value", details)).isFalse();

        props.getEncryption().setMasterKey("another-master-key-for-aes-256-bit!!");
        ApiKeyEncryptionService enc = new ApiKeyEncryptionService(props);
        var shortKey = enc.encrypt("ab");
        assertThat(shortKey.last4()).isEqualTo("ab");
        assertThat(enc.decrypt(shortKey.cipherText(), shortKey.iv())).isEqualTo("ab");
        assertThatThrownBy(() -> enc.encrypt(" ")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> enc.decrypt(null, "iv")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> enc.decrypt("bad-b64", "bad-iv")).isInstanceOf(IllegalStateException.class);

        YoutubeChapterValidator validator = new YoutubeChapterValidator();
        assertThatThrownBy(() -> validator.validateStrict(List.of(
            new ChapterItemDto("00:00", "A", "S"),
            new ChapterItemDto("00:05", "B", "S"),
            new ChapterItemDto("00:30", "C", "S")
        ))).isInstanceOf(BadRequestException.class);

        List<ChapterItemDto> padded = validator.enforceAndNormalize(List.of(
            new ChapterItemDto("01:02:03", "Late Chapter", "Desc")
        ));
        assertThat(padded).hasSize(3);
        assertThat(padded.get(0).timestamp()).isEqualTo("00:00");
        assertThat(validator.enforceAndNormalize(null)).hasSize(3);
    }

    @Test
    void schemaMigrationServiceSkipsNonPostgresAndRunsIdempotentlyForPostgres() throws Exception {
        DataSource dataSource = mock(DataSource.class);
        Connection connection = mock(Connection.class);
        DatabaseMetaData metaData = mock(DatabaseMetaData.class);
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.getMetaData()).thenReturn(metaData);

        SchemaMigrationService migrationService = new SchemaMigrationService(dataSource, jdbc);

        when(metaData.getDatabaseProductName()).thenReturn("H2");
        migrationService.run(new DefaultApplicationArguments());
        verify(jdbc, never()).execute(anyString());

        when(metaData.getDatabaseProductName()).thenReturn("PostgreSQL");
        when(jdbc.queryForObject(anyString(), eq(Integer.class), any())).thenReturn(0, 1);
        migrationService.run(new DefaultApplicationArguments());
        verify(jdbc, Mockito.atLeast(2)).execute(anyString());
    }

    @Test
    void coversEntityLifecycleCallbacksAndExceptionConstructors() {
        User user = User.builder().email("e@test.dev").fullName("Entity").passwordHash("pw").build();
        WorkspaceProject project = WorkspaceProject.builder().user(user).title("Proj").sourceType(SourceType.TEXT).build();
        GenerationRun run = GenerationRun.builder()
            .project(project)
            .user(user)
            .runType(GenerationRunType.PUBLISHING_KIT)
            .inputPayload("raw")
            .modelUsed("gemini-4-hydrogen")
            .tone("Crisp")
            .outputJson("{}")
            .build();
        ai.studiopulse.backend.entity.VideoPublishRevision rev = ai.studiopulse.backend.entity.VideoPublishRevision.builder()
            .userId(UUID.randomUUID())
            .videoId("LvK_GMColPE")
            .actionType("METADATA_UPDATE")
            .newTitle("Title")
            .build();

        try {
            var userPre = User.class.getDeclaredMethod("prePersist");
            userPre.setAccessible(true);
            userPre.invoke(user);
            var userUpd = User.class.getDeclaredMethod("preUpdate");
            userUpd.setAccessible(true);
            userUpd.invoke(user);

            var runPre = GenerationRun.class.getDeclaredMethod("prePersist");
            runPre.setAccessible(true);
            runPre.invoke(run);
            assertThat(run.getCreatedAt()).isNotNull();
            assertThat(run.getCacheHit()).isFalse();

            var revPre = ai.studiopulse.backend.entity.VideoPublishRevision.class.getDeclaredMethod("prePersist");
            revPre.setAccessible(true);
            revPre.invoke(rev);
            assertThat(rev.getCreatedAt()).isNotNull();
            assertThat(rev.getViewsBefore()).isZero();
        } catch (Exception ex) {
            throw new AssertionError(ex);
        }

        var apiEx = new ai.studiopulse.backend.exception.ApiException(
            org.springframework.http.HttpStatus.BAD_REQUEST, "Title", "Msg", new RuntimeException("cause")
        );
        assertThat(apiEx.getTitle()).isEqualTo("Title");
        var aiEx = new AiServiceException(org.springframework.http.HttpStatus.BAD_GATEWAY, "AI", "Detail");
        assertThat(aiEx.getTitle()).isEqualTo("AI");
        var dupEx = new ai.studiopulse.backend.exception.DuplicateResourceException("Dup");
        assertThat(dupEx.getStatus()).isEqualTo(org.springframework.http.HttpStatus.CONFLICT);

        // WorkspaceProject @PreUpdate + CustomUserDetails contract
        WorkspaceProject wp = WorkspaceProject.builder().user(user).title("Proj").sourceType(SourceType.TEXT).build();
        try {
            var wpPre = WorkspaceProject.class.getDeclaredMethod("prePersist");
            wpPre.setAccessible(true);
            wpPre.invoke(wp);
            var wpUpd = WorkspaceProject.class.getDeclaredMethod("preUpdate");
            wpUpd.setAccessible(true);
            wpUpd.invoke(wp);
            assertThat(wp.getUpdatedAt()).isNotNull();
        } catch (Exception ex) {
            throw new AssertionError(ex);
        }
        CustomUserDetails cud = new CustomUserDetails(user);
        assertThat(cud.getUsername()).isEqualTo("e@test.dev");
        assertThat(cud.isAccountNonExpired()).isTrue();
        assertThat(cud.isAccountNonLocked()).isTrue();
        assertThat(cud.isCredentialsNonExpired()).isTrue();
        assertThat(cud.isEnabled()).isTrue();

        // GlobalExceptionHandler constraint violation direct test
        ai.studiopulse.backend.exception.GlobalExceptionHandler geh = new ai.studiopulse.backend.exception.GlobalExceptionHandler();
        jakarta.servlet.http.HttpServletRequest mockReq = mock(jakarta.servlet.http.HttpServletRequest.class);
        when(mockReq.getRequestURI()).thenReturn("/api/test");
        jakarta.validation.ConstraintViolation<?> violation = mock(jakarta.validation.ConstraintViolation.class);
        jakarta.validation.Path mockPath = mock(jakarta.validation.Path.class);
        when(mockPath.toString()).thenReturn("field");
        when(violation.getPropertyPath()).thenReturn(mockPath);
        when(violation.getMessage()).thenReturn("must not be blank");
        var pd = geh.handleConstraintViolation(
            new jakarta.validation.ConstraintViolationException(java.util.Set.of(violation)),
            mockReq
        );
        assertThat(pd.getStatus()).isEqualTo(400);
    }
}
