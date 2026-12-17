package ai.studiopulse.backend.repository;

import ai.studiopulse.backend.entity.LaunchSubscriber;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface LaunchSubscriberRepository extends JpaRepository<LaunchSubscriber, UUID> {
    Optional<LaunchSubscriber> findByEmailIgnoreCase(String email);
}
