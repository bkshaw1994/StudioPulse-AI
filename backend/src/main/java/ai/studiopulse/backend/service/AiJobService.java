package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.GenerationDtos.GenerationRunResponse;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class AiJobService {

    private static final String JOB_KEY_PREFIX = "studiopulse:ai:job:";
    private static final Duration JOB_TTL = Duration.ofHours(2);
    private static final int MAX_LOCAL_JOBS = 500;

    public record AiJobStatusResponse(
        String jobId,
        UUID userId,
        UUID projectId,
        String status,
        String stage,
        GenerationRunResponse run,
        String errorMessage,
        Instant updatedAt
    ) {}

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final Map<String, AiJobStatusResponse> localJobStore = new ConcurrentHashMap<>();

    public void save(AiJobStatusResponse job) {
        if (localJobStore.size() >= MAX_LOCAL_JOBS) {
            Instant cutoff = Instant.now().minus(JOB_TTL);
            localJobStore.entrySet().removeIf(e -> e.getValue().updatedAt() == null || e.getValue().updatedAt().isBefore(cutoff));
            if (localJobStore.size() >= MAX_LOCAL_JOBS) {
                var it = localJobStore.entrySet().iterator();
                int remove = (localJobStore.size() - MAX_LOCAL_JOBS) + 32;
                while (it.hasNext() && remove > 0) {
                    it.next();
                    it.remove();
                    remove--;
                }
            }
        }
        localJobStore.put(job.jobId(), job);
        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(
                    JOB_KEY_PREFIX + job.jobId(),
                    objectMapper.writeValueAsString(job),
                    JOB_TTL
                );
            } catch (Exception ex) {
                log.debug("Redis async job write skipped: {}", ex.getClass().getSimpleName());
            }
        }
    }

    public AiJobStatusResponse getOwnedJob(String jobId, UUID userId) {
        AiJobStatusResponse job = findJob(jobId);
        if (job == null || !userId.equals(job.userId())) {
            throw new ResourceNotFoundException("AI generation job not found");
        }
        return job;
    }

    private AiJobStatusResponse findJob(String jobId) {
        if (redisTemplate != null) {
            try {
                String json = redisTemplate.opsForValue().get(JOB_KEY_PREFIX + jobId);
                if (json != null && !json.isBlank()) {
                    return objectMapper.readValue(json, AiJobStatusResponse.class);
                }
            } catch (JsonProcessingException ex) {
                log.debug("Failed to deserialize async job: {}", ex.getClass().getSimpleName());
            } catch (Exception ex) {
                log.debug("Redis job lookup skipped: {}", ex.getClass().getSimpleName());
            }
        }
        return localJobStore.get(jobId);
    }
}
