package ai.studiopulse.backend.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.Arrays;
import java.util.Comparator;
import java.util.stream.Collectors;

/**
 * Lightweight versioned SQL migration runner tracking applied scripts in studiopulse_schema_migrations.
 * Compatible with Flyway-style V{n}__*.sql files in classpath:db/migration/.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SchemaMigrationService implements ApplicationRunner {

    private final DataSource dataSource;
    private final JdbcTemplate jdbcTemplate;

    @Override
    public void run(ApplicationArguments args) {
        String dbProduct = "";
        try (Connection conn = dataSource.getConnection()) {
            dbProduct = conn.getMetaData().getDatabaseProductName();
        } catch (Exception ex) {
            log.debug("Could not inspect database product name: {}", ex.getMessage());
        }
        if (!dbProduct.toLowerCase().contains("postgresql")) {
            return;
        }

        jdbcTemplate.execute("""
            CREATE TABLE IF NOT EXISTS studiopulse_schema_migrations (
                version VARCHAR(120) PRIMARY KEY,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """);

        try {
            PathMatchingResourcePatternResolver resolver = new PathMatchingResourcePatternResolver();
            Resource[] resources = resolver.getResources("classpath:db/migration/V*.sql");
            Arrays.sort(resources, Comparator.comparing(r -> r.getFilename() != null ? r.getFilename() : ""));

            for (Resource res : resources) {
                String filename = res.getFilename();
                if (filename == null) continue;

                Integer count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM studiopulse_schema_migrations WHERE version = ?",
                    Integer.class,
                    filename
                );
                if (count != null && count > 0) {
                    continue;
                }

                String sql = new String(res.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
                for (String stmt : sql.split(";")) {
                    String cleaned = stripLineComments(stmt);
                    if (!cleaned.isEmpty()) {
                        jdbcTemplate.execute(cleaned);
                    }
                }
                jdbcTemplate.update(
                    "INSERT INTO studiopulse_schema_migrations (version) VALUES (?)",
                    filename
                );
                log.info("Applied schema migration {}", filename);
            }
        } catch (Exception ex) {
            log.warn("Schema migration pass skipped/warning: {}", ex.getMessage());
        }
    }

    static String stripLineComments(String sqlStatement) {
        if (sqlStatement == null) {
            return "";
        }
        return Arrays.stream(sqlStatement.split("\\R"))
            .filter(line -> !line.trim().startsWith("--"))
            .collect(Collectors.joining("\n"))
            .trim();
    }
}
