package ai.studiopulse.backend.exception;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

import static org.assertj.core.api.Assertions.assertThat;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void reportsMultipartUploadLimitAsPayloadTooLarge() {
        HttpServletRequest request = new MockHttpServletRequest("POST", "/api/shorts-queue/short-id/post-now");

        var response = handler.handleMaxUploadSizeExceededException(
            new MaxUploadSizeExceededException(8L * 1024 * 1024),
            new HttpHeaders(),
            HttpStatus.INTERNAL_SERVER_ERROR,
            new ServletWebRequest(request)
        );
        var problem = (ProblemDetail) response.getBody();

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE);
        assertThat(problem).isNotNull();
        assertThat(problem.getStatus()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE.value());
        assertThat(problem.getTitle()).isEqualTo("Upload Too Large");
        assertThat(problem.getDetail()).contains("MULTIPART_MAX_FILE_SIZE=100MB");
        assertThat(problem.getInstance().toString()).isEqualTo("/api/shorts-queue/short-id/post-now");
    }
}
