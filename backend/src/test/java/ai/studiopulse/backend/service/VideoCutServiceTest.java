package ai.studiopulse.backend.service;

import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.service.VideoCutService.CommandResult;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class VideoCutServiceTest {

    @TempDir
    Path tempDir;

    @Test
    void parsesTimeWindowsAndCutsYoutubeSectionToVerticalShort() throws Exception {
        var win = VideoCutService.parseTimeWindow("02:10 - 02:42");
        assertThat(win.startSeconds()).isEqualTo(130);
        assertThat(win.endSeconds()).isEqualTo(162);
        assertThat(win.durationSeconds()).isEqualTo(32);

        var clamped = VideoCutService.parseTimeWindow("01:00 - 03:30");
        assertThat(clamped.durationSeconds()).isEqualTo(58);

        var invalid = VideoCutService.parseTimeWindow("bad");
        assertThat(invalid.startSeconds()).isZero();
        assertThat(invalid.endSeconds()).isEqualTo(30);

        UUID shortId = UUID.randomUUID();
        VideoCutService service = new VideoCutService(
            tempDir,
            (cmd, timeout) -> {
                String joined = String.join(" ", cmd);
                if (joined.contains("yt-dlp")) {
                    for (int i = 0; i < cmd.size() - 1; i++) {
                        if ("-o".equals(cmd.get(i))) {
                            Files.write(Path.of(cmd.get(i + 1).replace("%(ext)s", "mp4")), new byte[] {1, 2, 3});
                            break;
                        }
                    }
                    return new CommandResult(0, "downloaded");
                }
                Files.write(Path.of(cmd.getLast()), new byte[] {9, 8, 7, 6});
                return new CommandResult(0, "encoded");
            },
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );

        Path output = service.cutYoutubeClipToShort(shortId, "CoHMn6F2cQk", "02:10 - 02:42", "CLUTCH PARRY!");
        assertThat(Files.exists(output)).isTrue();
        assertThat(Files.exists(tempDir.resolve(shortId + "_src.mp4"))).isFalse();

        service.deleteClipIfExists(output.toString());
        assertThat(Files.exists(output)).isFalse();
    }

    @Test
    void trimsUploadedSourceVideoAndHandlesValidationErrors() throws Exception {
        UUID shortId = UUID.randomUUID();
        VideoCutService service = new VideoCutService(
            tempDir,
            (cmd, timeout) -> {
                if (String.join(" ", cmd).contains("drawtext")) {
                    return new CommandResult(1, "font fail");
                }
                Files.write(Path.of(cmd.getLast()), new byte[] {4, 5, 6});
                return new CommandResult(0, "ok");
            },
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );

        Path output = service.cutUploadedSourceToShort(shortId, new byte[] {1, 2, 3, 4}, "00:15 - 00:45", "TEST");
        assertThat(Files.exists(output)).isTrue();

        assertThatThrownBy(() -> service.cutYoutubeClipToShort(shortId, "bad!", "00:00 - 00:30", "X"))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.cutUploadedSourceToShort(shortId, new byte[0], "00:00 - 00:30", "X"))
            .isInstanceOf(BadRequestException.class);
    }

    @Test
    void exercisesBinaryDiscoveryErrorPathsAndProcessExecution() {
        VideoCutService discovery = new VideoCutService();
        java.util.Optional<String> detectedFfmpeg = discovery.resolveFfmpegExecutable();
        java.util.Optional<String> detectedYtDlp = discovery.resolveYtDlpExecutable();
        detectedFfmpeg.ifPresent(p -> assertThat(Files.isExecutable(Path.of(p))).isTrue());
        detectedYtDlp.ifPresent(p -> assertThat(Files.isExecutable(Path.of(p))).isTrue());

        UUID shortId = UUID.randomUUID();
        VideoCutService failingDl = new VideoCutService(
            tempDir,
            (cmd, timeout) -> new CommandResult(1, "network blocked"),
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );
        assertThatThrownBy(() -> failingDl.cutYoutubeClipToShort(shortId, "CoHMn6F2cQk", "00:10 - 00:30", "A:B'C%"))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("yt-dlp");

        VideoCutService botGated = new VideoCutService(
            tempDir,
            (cmd, timeout) -> new CommandResult(1, "ERROR: Sign in to confirm you're not a bot. Use --cookies"),
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );
        assertThatThrownBy(() -> botGated.cutYoutubeClipToShort(shortId, "CoHMn6F2cQk", "00:10 - 00:30", "HOOK"))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("Upload your original local video file");

        VideoCutService failingEncode = new VideoCutService(
            tempDir,
            (cmd, timeout) -> new CommandResult(1, "ffmpeg error"),
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );
        assertThatThrownBy(() -> failingEncode.cutUploadedSourceToShort(shortId, new byte[] {1, 2, 3}, "00:10 - 00:30", "HOOK"))
            .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void retries403OnceAndDoesNotExposeSignedMediaUrls() throws Exception {
        UUID retryId = UUID.randomUUID();
        AtomicInteger retryAttempts = new AtomicInteger();
        VideoCutService retryingService = new VideoCutService(
            tempDir,
            (cmd, timeout) -> {
                if (cmd.getFirst().contains("yt-dlp")) {
                    if (retryAttempts.incrementAndGet() == 1) {
                        return new CommandResult(
                            1,
                            "Server returned 403 Forbidden https://cdn.example/video?sig=temporary-secret"
                        );
                    }
                    assertThat(cmd).contains("--force-overwrites", "--no-continue", "--extractor-args");
                    for (int i = 0; i < cmd.size() - 1; i++) {
                        if ("-o".equals(cmd.get(i))) {
                            Files.write(
                                Path.of(cmd.get(i + 1).replace("%(ext)s", "mp4")),
                                new byte[] {1, 2, 3}
                            );
                            break;
                        }
                    }
                    return new CommandResult(0, "downloaded");
                }
                Files.write(Path.of(cmd.getLast()), new byte[] {4, 5, 6});
                return new CommandResult(0, "encoded");
            },
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );

        assertThat(retryingService.cutYoutubeClipToShort(retryId, "CoHMn6F2cQk", "00:10 - 00:30", "HOOK"))
            .exists();
        assertThat(retryAttempts).hasValue(2);

        UUID deniedId = UUID.randomUUID();
        AtomicInteger deniedAttempts = new AtomicInteger();
        VideoCutService deniedService = new VideoCutService(
            tempDir,
            (cmd, timeout) -> {
                deniedAttempts.incrementAndGet();
                return new CommandResult(
                    1,
                    "Server returned 403 Forbidden https://cdn.example/video?sig=temporary-secret"
                );
            },
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );

        assertThatThrownBy(() -> deniedService.cutYoutubeClipToShort(
            deniedId,
            "CoHMn6F2cQk",
            "00:10 - 00:30",
            "HOOK"
        ))
            .isInstanceOfSatisfying(IllegalStateException.class, error -> {
                assertThat(error).hasMessageContaining("HTTP 403 after one retry");
                assertThat(error.getMessage()).doesNotContain("temporary-secret", "cdn.example");
            });
        assertThat(deniedAttempts).hasValue(2);

        // Mix Short on HTTP 403 switches to single native stream download and reuses it across all Mix parts
        UUID mixRetryId = UUID.randomUUID();
        AtomicInteger mixYtDlpCalls = new AtomicInteger();
        List<List<String>> mixFfmpegCmds = new ArrayList<>();
        VideoCutService mixFallbackSvc = new VideoCutService(
            tempDir,
            (cmd, timeout) -> {
                if (cmd.getFirst().contains("yt-dlp")) {
                    if (mixYtDlpCalls.incrementAndGet() == 1) {
                        assertThat(cmd).contains("--download-sections");
                        return new CommandResult(1, "HTTP Error 403: Forbidden");
                    }
                    assertThat(cmd).doesNotContain("--download-sections");
                    for (int i = 0; i < cmd.size() - 1; i++) {
                        if ("-o".equals(cmd.get(i))) {
                            Files.write(Path.of(cmd.get(i + 1).replace("%(ext)s", "mp4")), new byte[] {1, 2, 3});
                            break;
                        }
                    }
                    return new CommandResult(0, "full stream ok");
                }
                mixFfmpegCmds.add(List.copyOf(cmd));
                Files.write(Path.of(cmd.getLast()), new byte[] {4, 5, 6});
                return new CommandResult(0, "ok");
            },
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );
        assertThat(mixFallbackSvc.cutYoutubeClipToShort(
            mixRetryId,
            "CoHMn6F2cQk",
            "01:00 - 01:15, 02:30 - 02:45, 04:00 - 04:15",
            "MIX HOOK"
        )).exists();
        assertThat(mixYtDlpCalls).hasValue(2);
        long seekedEncodeCount = mixFfmpegCmds.stream()
            .filter(c -> c.contains("-ss"))
            .count();
        assertThat(seekedEncodeCount).isEqualTo(3);

        // HTTP 429 rate-limit reports clean guidance
        VideoCutService rateLimitedSvc = new VideoCutService(
            tempDir,
            (cmd, timeout) -> new CommandResult(1, "HTTP Error 429: Too Many Requests"),
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );
        assertThatThrownBy(() -> rateLimitedSvc.cutYoutubeClipToShort(UUID.randomUUID(), "CoHMn6F2cQk", "00:10 - 00:30", "X"))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("HTTP 429");
    }

    @Test
    void remuxesMixSegmentsAndAddsBriefBoundaryFades() throws Exception {
        List<List<String>> commands = new ArrayList<>();
        VideoCutService service = new VideoCutService(
            tempDir,
            (cmd, timeout) -> {
                commands.add(List.copyOf(cmd));
                Files.write(Path.of(cmd.getLast()), new byte[] {1, 2, 3});
                return new CommandResult(0, "ok");
            },
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );

        service.cutUploadedSourceToShort(
            UUID.randomUUID(),
            new byte[] {1, 2, 3},
            "00:05 - 00:12, 00:20 - 00:27",
            "A STRONG HOOK"
        );

        List<String> concatCommand = commands.stream()
            .filter(command -> command.contains("concat"))
            .findFirst()
            .orElseThrow();
        assertThat(concatCommand).contains("-c:v", "copy", "-c:a", "aac");
        assertThat(concatCommand).doesNotContain("libx264");

        List<List<String>> encodeCommands = commands.stream()
            .filter(command -> command.contains("-vf"))
            .toList();
        assertThat(encodeCommands).hasSize(2);
        String firstFilter = encodeCommands.getFirst().get(encodeCommands.getFirst().indexOf("-vf") + 1);
        String secondFilter = encodeCommands.getLast().get(encodeCommands.getLast().indexOf("-vf") + 1);
        assertThat(firstFilter).contains("fade=t=out").doesNotContain("fade=t=in");
        assertThat(secondFilter).contains("fade=t=in").doesNotContain("fade=t=out");

        String firstAudioFilter = encodeCommands.getFirst().get(encodeCommands.getFirst().indexOf("-af") + 1);
        String secondAudioFilter = encodeCommands.getLast().get(encodeCommands.getLast().indexOf("-af") + 1);
        assertThat(firstAudioFilter).contains("dynaudnorm").contains("afade=t=out");
        assertThat(secondAudioFilter).contains("dynaudnorm").contains("afade=t=in");

        // 5-clip Mix highlight window spanning 75 seconds (1 min - 1.5 mins) parses fully up to 90s
        var longMixWindows = VideoCutService.parseTimeWindows(
            "00:45 - 01:00, 02:10 - 02:25, 04:00 - 04:15, 06:20 - 06:35, 08:30 - 08:45"
        );
        assertThat(longMixWindows).hasSize(5);
        assertThat(longMixWindows.stream().mapToInt(VideoCutService.CutTimeWindow::durationSeconds).sum())
            .isEqualTo(75);
    }

    @Test
    void runsRealProcessRunnerWithDrawtextFallbackAndDefaultResolvers(@TempDir Path tempDir) throws Exception {
        VideoCutService defaultSvc = new VideoCutService();
        assertThat(defaultSvc.resolveFfmpegExecutable()).isNotNull();
        assertThat(defaultSvc.resolveYtDlpExecutable()).isNotNull();

        Path fakeYtDlp = tempDir.resolve("fake-ytdlp.sh");
        Files.writeString(
            fakeYtDlp,
            "#!/bin/sh\n"
                + "OUT=\"\"\n"
                + "while [ $# -gt 0 ]; do\n"
                + "  if [ \"$1\" = \"-o\" ]; then OUT=\"$2\"; shift 2; continue; fi\n"
                + "  shift\n"
                + "done\n"
                + "OUT=$(printf '%s' \"$OUT\" | sed 's/%(ext)s/mp4/')\n"
                + "printf 'src' > \"$OUT\"\n"
                + "exit 0\n"
        );
        fakeYtDlp.toFile().setExecutable(true);

        Path fakeFfmpeg = tempDir.resolve("fake-ffmpeg.sh");
        Files.writeString(
            fakeFfmpeg,
            "#!/bin/sh\n"
                + "ARGS=\"$*\"\n"
                + "OUT=\"\"\n"
                + "for a in \"$@\"; do OUT=\"$a\"; done\n"
                + "case \"$ARGS\" in\n"
                + "  *drawtext*) echo 'font failed'; exit 1 ;;\n"
                + "  *) printf 'mp4bytes' > \"$OUT\"; exit 0 ;;\n"
                + "esac\n"
        );
        fakeFfmpeg.toFile().setExecutable(true);

        VideoCutService procSvc = new VideoCutService(
            tempDir,
            VideoCutService::executeProcess,
            fakeFfmpeg.toString(),
            fakeYtDlp.toString()
        );
        UUID shortId = UUID.randomUUID();
        Path clipped = procSvc.cutYoutubeClipToShort(shortId, "vid12345678", "00:12 - 00:32", "LOOK: 100% WIN\\NOW");
        assertThat(Files.exists(clipped)).isTrue();
        assertThat(Files.readString(clipped)).isEqualTo("mp4bytes");

        // Local upload should also cleanly fall back when drawtext pass fails
        UUID uploadId = UUID.randomUUID();
        Path uploadedClip = procSvc.cutUploadedSourceToShort(uploadId, new byte[] {9, 8, 7}, "00:05 - 00:20", "BOSS TIP");
        assertThat(Files.exists(uploadedClip)).isTrue();

        // Multi-segment Mix Short window parsing + YouTube & local concatenation
        var mixWindows = VideoCutService.parseTimeWindows("00:10 - 00:18, 01:20 - 01:29, 03:40 - 03:49");
        assertThat(mixWindows).hasSize(3);

        UUID mixId = UUID.randomUUID();
        Path mixClip = procSvc.cutYoutubeClipToShort(
            mixId,
            "vid12345678",
            "00:10 - 00:18, 01:20 - 01:29, 03:40 - 03:49",
            "FULL VIDEO RECAP"
        );
        assertThat(Files.exists(mixClip)).isTrue();
        assertThat(Files.exists(tempDir.resolve(mixId + "_concat.txt"))).isFalse();

        UUID uploadMixId = UUID.randomUUID();
        Path uploadMix = procSvc.cutUploadedSourceToShort(
            uploadMixId,
            new byte[] {1, 2, 3, 4},
            "00:05 - 00:12, 01:00 - 01:08",
            "RECAP"
        );
        assertThat(Files.exists(uploadMix)).isTrue();

        // Empty bytes and invalid path cleanup
        assertThatThrownBy(() -> procSvc.cutUploadedSourceToShort(uploadId, new byte[0], "00:05 - 00:20", "HOOK"))
            .isInstanceOf(BadRequestException.class);
        procSvc.deleteClipIfExists(null);
        procSvc.deleteClipIfExists(clipped.toString());
        assertThat(Files.exists(clipped)).isFalse();

        // Full YouTube Short MP4 download + H.264/AAC normalization for Instagram Reels
        VideoCutService reelDlSvc = new VideoCutService(
            tempDir,
            (cmd, timeout) -> {
                for (String token : cmd) {
                    if (token.endsWith("%(ext)s")) {
                        Files.write(Path.of(token.replace("%(ext)s", "mp4")), new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'm', 'p', '4', '2'});
                    }
                    if (token.endsWith("_reel.mp4")) {
                        Files.write(Path.of(token), new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'm', 'p', '4', '2'});
                    }
                }
                return new VideoCutService.CommandResult(0, "ok");
            },
            fakeFfmpeg.toString(),
            fakeYtDlp.toString()
        );
        byte[] reelBytes = reelDlSvc.downloadFullYoutubeShortMp4("vidShort123");
        assertThat(reelBytes.length).isGreaterThan(8);

        VideoCutService reelBotFailSvc = new VideoCutService(
            tempDir,
            (cmd, timeout) -> new VideoCutService.CommandResult(1, "Sign in to confirm you're not a bot"),
            fakeFfmpeg.toString(),
            fakeYtDlp.toString()
        );
        assertThatThrownBy(() -> reelBotFailSvc.downloadFullYoutubeShortMp4("vidShort123"))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("viewer verification");

        VideoCutService reel403Svc = new VideoCutService(
            tempDir,
            (cmd, timeout) -> new VideoCutService.CommandResult(1, "ERROR: HTTP Error 403 Forbidden"),
            fakeFfmpeg.toString(),
            fakeYtDlp.toString()
        );
        assertThatThrownBy(() -> reel403Svc.downloadFullYoutubeShortMp4("vidShort123"))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("HTTP 403");
    }
}
