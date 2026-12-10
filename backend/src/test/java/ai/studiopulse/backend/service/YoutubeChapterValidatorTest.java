package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.GenerationDtos.ChapterItemDto;
import ai.studiopulse.backend.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class YoutubeChapterValidatorTest {

    private final YoutubeChapterValidator validator = new YoutubeChapterValidator();

    @Test
    void validateStrictAcceptsCompliantChapters() {
        List<ChapterItemDto> chapters = List.of(
            new ChapterItemDto("00:00", "Hook", "Intro"),
            new ChapterItemDto("00:25", "Architecture", "System layout"),
            new ChapterItemDto("02:10", "Demo", "Live walkthrough")
        );
        assertThatCode(() -> validator.validateStrict(chapters)).doesNotThrowAnyException();
    }

    @Test
    void validateStrictRejectsNonZeroStartOrCloseSpacing() {
        List<ChapterItemDto> badStart = List.of(
            new ChapterItemDto("00:05", "Hook", "Intro"),
            new ChapterItemDto("00:25", "Body", "Main"),
            new ChapterItemDto("01:00", "End", "Wrap")
        );
        assertThatThrownBy(() -> validator.validateStrict(badStart))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("00:00");

        List<ChapterItemDto> closeSpacing = List.of(
            new ChapterItemDto("00:00", "Hook", "Intro"),
            new ChapterItemDto("00:08", "Too Soon", "Less than 10s"),
            new ChapterItemDto("01:00", "End", "Wrap")
        );
        assertThatThrownBy(() -> validator.validateStrict(closeSpacing))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("10 seconds");
    }

    @Test
    void enforceAndNormalizeRepairsChaptersAndPassesStrictValidation() {
        List<ChapterItemDto> messy = List.of(
            new ChapterItemDto("00:15", "First", "Started late"),
            new ChapterItemDto("00:18", "Second", "Too close")
        );
        List<ChapterItemDto> repaired = validator.enforceAndNormalize(messy);

        assertThat(repaired).hasSizeGreaterThanOrEqualTo(3);
        assertThat(repaired.get(0).timestamp()).isEqualTo("00:00");
        assertThatCode(() -> validator.validateStrict(repaired)).doesNotThrowAnyException();
    }

    @Test
    void validatesEdgeCasesFormatsHoursAndSkipsInvalidEntries() {
        assertThatThrownBy(() -> validator.validateStrict(List.of(
            new ChapterItemDto("00:00", "A", "S")
        ))).isInstanceOf(BadRequestException.class);

        assertThatThrownBy(() -> validator.validateStrict(List.of(
            new ChapterItemDto("00:00", "A", "S"),
            new ChapterItemDto("01:00", "B", "S"),
            new ChapterItemDto("00:50", "C", "S")
        ))).isInstanceOf(BadRequestException.class);

        assertThatThrownBy(() -> validator.parseTimestampSeconds("")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> validator.parseTimestampSeconds("bad-time")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> validator.parseTimestampSeconds("01:65:10")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> validator.parseTimestampSeconds("05:75")).isInstanceOf(BadRequestException.class);

        assertThat(validator.formatTimestamp(3665)).isEqualTo("01:01:05");
        assertThat(validator.formatTimestamp(-5)).isEqualTo("00:00");

        List<ChapterItemDto> normalized = validator.enforceAndNormalize(java.util.Arrays.asList(
            null,
            new ChapterItemDto("bad", "Intro Fallback", null),
            new ChapterItemDto("01:05:10", "  Deep Dive  ", "Detailed"),
            new ChapterItemDto("00:20", "  ", "Skipped blank title")
        ));
        assertThat(normalized).hasSize(3);
        assertThat(normalized.get(0).timestamp()).isEqualTo("00:00");
        assertThat(normalized.get(1).timestamp()).isEqualTo("01:05:10");
    }
}
