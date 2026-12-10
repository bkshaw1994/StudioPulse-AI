package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.service.ApiKeyEncryptionService.EncryptedPayload;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ApiKeyEncryptionServiceTest {

    @Test
    void encryptsWithRandomIvAndDecryptsRoundTrip() {
        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("test-master-encryption-key-32-bytes");
        ApiKeyEncryptionService service = new ApiKeyEncryptionService(props);

        String secret = "AIzaSyExampleSecretKeyValue9988";
        EncryptedPayload first = service.encrypt(secret);
        EncryptedPayload second = service.encrypt(secret);

        assertThat(first.last4()).isEqualTo("9988");
        assertThat(first.iv()).isNotEqualTo(second.iv());
        assertThat(first.cipherText()).isNotEqualTo(second.cipherText());
        assertThat(service.decrypt(first.cipherText(), first.iv())).isEqualTo(secret);
        assertThat(service.decrypt(second.cipherText(), second.iv())).isEqualTo(secret);
    }
}
