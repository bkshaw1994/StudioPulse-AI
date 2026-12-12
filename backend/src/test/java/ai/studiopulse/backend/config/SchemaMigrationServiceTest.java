package ai.studiopulse.backend.config;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SchemaMigrationServiceTest {

    @Test
    void stripLineCommentsPreservesStatementsAfterCommentHeader() {
        String raw = """
            -- Header comment
            -- Second comment line
            ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS cut_clip_status VARCHAR(24)
            """;
        assertThat(SchemaMigrationService.stripLineComments(raw))
            .isEqualTo("ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS cut_clip_status VARCHAR(24)");
        assertThat(SchemaMigrationService.stripLineComments("  -- only a comment\n")).isEmpty();
        assertThat(SchemaMigrationService.stripLineComments(null)).isEmpty();
    }

    @Test
    void runsPendingMigrationsAgainstPostgresMetadata() throws Exception {
        DataSource ds = Mockito.mock(DataSource.class);
        Connection conn = Mockito.mock(Connection.class);
        DatabaseMetaData meta = Mockito.mock(DatabaseMetaData.class);
        when(ds.getConnection()).thenReturn(conn);
        when(conn.getMetaData()).thenReturn(meta);
        when(meta.getDatabaseProductName()).thenReturn("PostgreSQL");

        JdbcTemplate jdbc = Mockito.mock(JdbcTemplate.class);
        when(jdbc.queryForObject(anyString(), eq(Integer.class), anyString())).thenReturn(0);

        SchemaMigrationService svc = new SchemaMigrationService(ds, jdbc);
        svc.run(new DefaultApplicationArguments());

        verify(jdbc, atLeastOnce()).execute(
            "ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS cut_clip_status VARCHAR(24) NOT NULL DEFAULT 'PENDING'"
        );
    }
}
