package ai.studiopulse.backend.security;

import ai.studiopulse.backend.exception.BadRequestException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class UploadSecurityValidatorTest {

    @Test
    void validatesRealImageSignaturesAndRejectsSpoofedOrOversizedPayloads() {
        byte[] png = new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00};
        byte[] jpeg = new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0};
        byte[] webp = new byte[] {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'E', 'B', 'P'};

        assertThat(UploadSecurityValidator.validateImagePayload(png, "image/png", 1024, false))
            .isEqualTo("image/png");
        assertThat(UploadSecurityValidator.validateImagePayload(jpeg, "image/jpg", 1024, false))
            .isEqualTo("image/jpeg");
        assertThat(UploadSecurityValidator.validateImagePayload(webp, "image/webp", 1024, true))
            .isEqualTo("image/webp");

        assertThatThrownBy(() -> UploadSecurityValidator.validateImagePayload(webp, "image/webp", 1024, false))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> UploadSecurityValidator.validateImagePayload(png, "image/jpeg", 1024, true))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("does not match");
        assertThatThrownBy(() -> UploadSecurityValidator.validateImagePayload(new byte[] {'<', 's', 'v', 'g'}, "image/png", 1024, true))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> UploadSecurityValidator.validateImagePayload(png, "image/png", 4, true))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("maximum size");
    }

    @Test
    void validatesVideoAndAudioSignaturesAndBlocksPathTraversal(@TempDir Path baseDir) {
        byte[] mp4 = new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'};
        byte[] webm = new byte[] {0x1A, 0x45, (byte) 0xDF, (byte) 0xA3, 0x01};
        byte[] mp3 = new byte[] {'I', 'D', '3', 0x03, 0x00};
        byte[] wav = new byte[] {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};

        UploadSecurityValidator.validateVideoPayload(mp4, "video/mp4", 1024);
        UploadSecurityValidator.validateVideoPayload(webm, "video/webm", 1024);
        assertThat(UploadSecurityValidator.validateAiMediaPayload(mp3, "audio/mpeg")).isEqualTo("audio/mpeg");
        assertThat(UploadSecurityValidator.validateAiMediaPayload(wav, "audio/wav")).isEqualTo("audio/wav");

        assertThatThrownBy(() -> UploadSecurityValidator.validateVideoPayload(new byte[] {0x4D, 0x5A, 0x00}, "video/mp4", 1024))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> UploadSecurityValidator.validateAiMediaPayload(new byte[] {'<', 'h', 't', 'm', 'l'}, "audio/mp3"))
            .isInstanceOf(BadRequestException.class);

        Path safe = UploadSecurityValidator.resolveContainedPath(baseDir, "clip-123.mp4");
        assertThat(safe).isEqualTo(baseDir.resolve("clip-123.mp4").toAbsolutePath().normalize());

        assertThatThrownBy(() -> UploadSecurityValidator.resolveContainedPath(baseDir, "../../etc/passwd"))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("escapes");
        assertThatThrownBy(() -> UploadSecurityValidator.resolveContainedPath(baseDir, "/tmp/evil.mp4"))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> UploadSecurityValidator.resolveContainedPath(baseDir, "bad\0name.mp4"))
            .isInstanceOf(BadRequestException.class);
    }
}
