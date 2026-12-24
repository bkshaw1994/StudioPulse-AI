package ai.studiopulse.backend.security;

import ai.studiopulse.backend.exception.BadRequestException;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Set;

/**
 * Validates uploaded media/image payloads using size limits and magic-byte inspection,
 * and enforces strict directory containment when resolving generated file paths.
 */
public final class UploadSecurityValidator {

    public static final int MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;
    public static final int MAX_CRITIQUE_IMAGE_BYTES = 10 * 1024 * 1024;
    public static final int MAX_AI_MEDIA_BYTES = 50 * 1024 * 1024;
    public static final int MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024;

    private UploadSecurityValidator() {}

    public static String validateImagePayload(byte[] bytes, String declaredMimeType, int maxBytes, boolean allowWebp) {
        if (bytes == null || bytes.length == 0) {
            throw new BadRequestException("Uploaded image payload is empty");
        }
        if (bytes.length > maxBytes) {
            throw new BadRequestException("Uploaded image exceeds maximum size limit of " + (maxBytes / (1024 * 1024)) + " MB");
        }

        String detected = detectImageMimeType(bytes, allowWebp);
        if (detected == null) {
            throw new BadRequestException(
                allowWebp
                    ? "Invalid image file signature. Only PNG, JPEG, or WEBP files are accepted."
                    : "Invalid image file signature. Only PNG or JPEG files are accepted."
            );
        }

        if (declaredMimeType != null && !declaredMimeType.isBlank()) {
            String normalizedDeclared = normalizeImageMime(declaredMimeType);
            if (!detected.equals(normalizedDeclared)) {
                throw new BadRequestException("Image content does not match declared format '" + declaredMimeType + "'");
            }
        }
        return detected;
    }

    public static void validateVideoPayload(byte[] bytes, String declaredMimeType, int maxBytes) {
        if (bytes == null || bytes.length == 0) {
            throw new BadRequestException("Uploaded video file is empty");
        }
        if (bytes.length > maxBytes) {
            throw new BadRequestException("Uploaded video exceeds maximum size limit of " + (maxBytes / (1024 * 1024)) + " MB");
        }
        if (!isRecognizedVideoSignature(bytes)) {
            throw new BadRequestException("Invalid video file signature. Upload a valid MP4, MOV, WebM, or AVI file.");
        }
        if (declaredMimeType != null && !declaredMimeType.isBlank()) {
            String lower = declaredMimeType.toLowerCase(Locale.ROOT);
            if (!lower.startsWith("video/") && !"application/octet-stream".equals(lower)) {
                throw new BadRequestException("Unsupported video content type '" + declaredMimeType + "'");
            }
        }
    }

    public static String validateAiMediaPayload(byte[] bytes, String declaredMimeType) {
        if (bytes == null || bytes.length == 0) {
            throw new BadRequestException("Uploaded media clip is empty");
        }
        if (bytes.length > MAX_AI_MEDIA_BYTES) {
            throw new BadRequestException("Uploaded media clip exceeds 50 MB limit");
        }

        String detected = detectAudioOrVideoMime(bytes);
        if (detected == null) {
            throw new BadRequestException("Unsupported or corrupted media clip signature. Upload MP3, WAV, OGG, FLAC, AAC, MP4, MOV, or WebM.");
        }
        if (declaredMimeType != null && !declaredMimeType.isBlank()) {
            String lower = declaredMimeType.toLowerCase(Locale.ROOT);
            if (!lower.startsWith("audio/") && !lower.startsWith("video/") && !"application/octet-stream".equals(lower)) {
                throw new BadRequestException("Unsupported media content type '" + declaredMimeType + "'");
            }
        }
        return detected;
    }

    public static Path resolveContainedPath(Path baseDirectory, String candidatePath) {
        if (baseDirectory == null || candidatePath == null || candidatePath.isBlank()) {
            throw new BadRequestException("Invalid file path");
        }
        if (candidatePath.indexOf('\0') >= 0) {
            throw new BadRequestException("Invalid file path");
        }
        Path normalizedBase = baseDirectory.toAbsolutePath().normalize();
        if (Files.isSymbolicLink(normalizedBase)) {
            throw new BadRequestException("Storage directory symlink is not permitted");
        }
        Path resolved = normalizedBase.resolve(candidatePath).normalize();
        if (!resolved.startsWith(normalizedBase) || Files.isSymbolicLink(resolved)) {
            throw new BadRequestException("File path escapes allowed storage directory");
        }
        if (Files.exists(normalizedBase, LinkOption.NOFOLLOW_LINKS) && Files.exists(resolved, LinkOption.NOFOLLOW_LINKS)) {
            try {
                Path realBase = normalizedBase.toRealPath();
                Path realResolved = resolved.toRealPath();
                if (!realResolved.startsWith(realBase)) {
                    throw new BadRequestException("File path escapes allowed storage directory");
                }
            } catch (IOException ex) {
                throw new BadRequestException("Unable to verify storage path safety");
            }
        }
        return resolved;
    }

    /**
     * Validates an external HTTP/HTTPS URL against scheme and allowed host suffix constraints to prevent SSRF.
     */
    public static URI validateAllowedRemoteUri(String rawUrl, Set<String> allowedHostSuffixes, boolean requireHttps) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new BadRequestException("URL must not be blank");
        }
        URI parsed;
        try {
            parsed = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid URL format");
        }
        String scheme = parsed.getScheme() != null ? parsed.getScheme().toLowerCase(Locale.ROOT) : "";
        boolean validScheme = requireHttps ? "https".equals(scheme) : ("https".equals(scheme) || "http".equals(scheme));
        String host = parsed.getHost() != null ? parsed.getHost().toLowerCase(Locale.ROOT) : "";
        if (!validScheme || host.isBlank() || parsed.getUserInfo() != null) {
            throw new BadRequestException("Unsupported URL scheme or host");
        }
        if (allowedHostSuffixes != null && !allowedHostSuffixes.isEmpty()) {
            boolean allowed = false;
            for (String suffix : allowedHostSuffixes) {
                String cleanSuffix = suffix.toLowerCase(Locale.ROOT);
                if (host.equals(cleanSuffix) || host.endsWith("." + cleanSuffix)) {
                    allowed = true;
                    break;
                }
            }
            if (!allowed) {
                throw new BadRequestException("URL host is not in the permitted domain allowlist");
            }
        }
        return parsed;
    }

    private static String normalizeImageMime(String mimeType) {
        String lower = mimeType.trim().toLowerCase(Locale.ROOT);
        return "image/jpg".equals(lower) ? "image/jpeg" : lower;
    }

    private static String detectImageMimeType(byte[] bytes, boolean allowWebp) {
        if (bytes.length >= 8
            && (bytes[0] & 0xFF) == 0x89
            && bytes[1] == 0x50
            && bytes[2] == 0x4E
            && bytes[3] == 0x47
            && bytes[4] == 0x0D
            && bytes[5] == 0x0A
            && bytes[6] == 0x1A
            && bytes[7] == 0x0A) {
            return "image/png";
        }
        if (bytes.length >= 3
            && (bytes[0] & 0xFF) == 0xFF
            && (bytes[1] & 0xFF) == 0xD8
            && (bytes[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        if (allowWebp && bytes.length >= 12
            && asciiAt(bytes, 0, "RIFF")
            && asciiAt(bytes, 8, "WEBP")) {
            return "image/webp";
        }
        return null;
    }

    private static boolean isRecognizedVideoSignature(byte[] bytes) {
        // MP4 / MOV / M4V ISO Base Media File Format ("ftyp" at offset 4)
        if (bytes.length >= 12 && asciiAt(bytes, 4, "ftyp")) {
            return true;
        }
        // WebM / Matroska EBML header (1A 45 DF A3)
        if (bytes.length >= 4
            && (bytes[0] & 0xFF) == 0x1A
            && (bytes[1] & 0xFF) == 0x45
            && (bytes[2] & 0xFF) == 0xDF
            && (bytes[3] & 0xFF) == 0xA3) {
            return true;
        }
        // AVI RIFF header
        return bytes.length >= 12 && asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "AVI ");
    }

    private static String detectAudioOrVideoMime(byte[] bytes) {
        if (bytes.length >= 12 && asciiAt(bytes, 4, "ftyp")) {
            String brand = new String(bytes, 8, 4, StandardCharsets.US_ASCII);
            return brand.startsWith("M4A") ? "audio/mp4" : "video/mp4";
        }
        if (bytes.length >= 4
            && (bytes[0] & 0xFF) == 0x1A
            && (bytes[1] & 0xFF) == 0x45
            && (bytes[2] & 0xFF) == 0xDF
            && (bytes[3] & 0xFF) == 0xA3) {
            return "video/webm";
        }
        if (bytes.length >= 12 && asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WAVE")) {
            return "audio/wav";
        }
        if (bytes.length >= 12 && asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "AVI ")) {
            return "video/x-msvideo";
        }
        if (bytes.length >= 4 && asciiAt(bytes, 0, "OggS")) {
            return "audio/ogg";
        }
        if (bytes.length >= 4 && asciiAt(bytes, 0, "fLaC")) {
            return "audio/flac";
        }
        if (bytes.length >= 3 && asciiAt(bytes, 0, "ID3")) {
            return "audio/mpeg";
        }
        if (bytes.length >= 2 && (bytes[0] & 0xFF) == 0xFF && ((bytes[1] & 0xE0) == 0xE0)) {
            int layer = (bytes[1] >> 1) & 0x03;
            return layer == 0 ? "audio/aac" : "audio/mpeg";
        }
        return null;
    }

    private static boolean asciiAt(byte[] bytes, int offset, String expected) {
        if (bytes.length < offset + expected.length()) {
            return false;
        }
        for (int i = 0; i < expected.length(); i++) {
            if ((bytes[offset + i] & 0xFF) != expected.charAt(i)) {
                return false;
            }
        }
        return true;
    }
}
