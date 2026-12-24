package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;

@Service
public class ApiKeyEncryptionService {

    private static final String ALGORITHM = "AES/GCM/NoPadding";
    private static final int IV_LENGTH_BYTES = 12;
    private static final int TAG_LENGTH_BITS = 128;
    private static final String KNOWN_DEV_DEFAULT = "studiopulse-master-encryption-key-32bytes!";

    private final SecretKey masterKey;
    private final SecureRandom secureRandom = new SecureRandom();

    public record EncryptedPayload(String cipherText, String iv, String last4) {}

    public ApiKeyEncryptionService(AppProperties appProperties) {
        this(appProperties, null);
    }

    @Autowired
    public ApiKeyEncryptionService(AppProperties appProperties, Environment env) {
        String rawMasterKey = appProperties.getEncryption().getMasterKey();
        if (rawMasterKey == null || rawMasterKey.isBlank()) {
            throw new IllegalStateException("app.encryption.master-key must be configured");
        }
        if (env != null && !env.acceptsProfiles(Profiles.of("dev", "test"))
            && (KNOWN_DEV_DEFAULT.equals(rawMasterKey.trim()) || rawMasterKey.trim().length() < 32)) {
            throw new IllegalStateException("ENCRYPTION_MASTER_KEY must be at least 32 characters and not the development default in production");
        }
        this.masterKey = deriveAes256Key(rawMasterKey.trim());
    }

    public EncryptedPayload encrypt(String plainApiKey) {
        if (plainApiKey == null || plainApiKey.isBlank()) {
            throw new IllegalArgumentException("API key must not be blank");
        }
        String trimmed = plainApiKey.trim();
        byte[] iv = new byte[IV_LENGTH_BYTES];
        secureRandom.nextBytes(iv);

        try {
            Cipher cipher = Cipher.getInstance(ALGORITHM);
            cipher.init(Cipher.ENCRYPT_MODE, masterKey, new GCMParameterSpec(TAG_LENGTH_BITS, iv));
            byte[] encryptedBytes = cipher.doFinal(trimmed.getBytes(StandardCharsets.UTF_8));

            String cipherText = Base64.getEncoder().encodeToString(encryptedBytes);
            String ivEncoded = Base64.getEncoder().encodeToString(iv);
            String last4 = trimmed.length() >= 4
                ? trimmed.substring(trimmed.length() - 4)
                : trimmed;

            return new EncryptedPayload(cipherText, ivEncoded, last4);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to encrypt API key", ex);
        }
    }

    public String decrypt(String cipherTextBase64, String ivBase64) {
        if (cipherTextBase64 == null || ivBase64 == null) {
            throw new IllegalArgumentException("Encrypted payload and IV are required");
        }
        try {
            byte[] iv = Base64.getDecoder().decode(ivBase64);
            byte[] cipherBytes = Base64.getDecoder().decode(cipherTextBase64);

            Cipher cipher = Cipher.getInstance(ALGORITHM);
            cipher.init(Cipher.DECRYPT_MODE, masterKey, new GCMParameterSpec(TAG_LENGTH_BITS, iv));
            byte[] plainBytes = cipher.doFinal(cipherBytes);
            return new String(plainBytes, StandardCharsets.UTF_8);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to decrypt stored API key", ex);
        }
    }

    private SecretKey deriveAes256Key(String rawKey) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(rawKey.getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(digest, "AES");
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", ex);
        }
    }
}
