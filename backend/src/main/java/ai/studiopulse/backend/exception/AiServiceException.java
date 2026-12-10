package ai.studiopulse.backend.exception;

import org.springframework.http.HttpStatus;

public class AiServiceException extends ApiException {

    public AiServiceException(HttpStatus status, String title, String message) {
        super(status, title, message);
    }

    public AiServiceException(HttpStatus status, String title, String message, Throwable cause) {
        super(status, title, message, cause);
    }
}
