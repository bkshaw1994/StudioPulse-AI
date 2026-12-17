package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.YoutubePublishDtos.LiveYoutubeVideoResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.OauthUrlResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.SaveYoutubeOauthCredentialsRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.ThumbnailUploadRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.ThumbnailUploadResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.UpdateYoutubeVideoRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.UpdateYoutubeVideoResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.VideoRevisionResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.YoutubeConnectionStatusResponse;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.HistoryService;
import ai.studiopulse.backend.service.YoutubePublishService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class YoutubePublishControllerTest {

    @Mock
    private YoutubePublishService youtubePublishService;
    @Mock
    private HistoryService historyService;

    @Test
    void delegatesAllEndpointsAndRecordsHistoryEvents() {
        UUID userId = UUID.randomUUID();
        UUID revisionId = UUID.randomUUID();
        CustomUserDetails principal = new CustomUserDetails(User.builder()
            .id(userId)
            .email("creator@example.com")
            .fullName("Creator")
            .passwordHash("hash")
            .build());
        YoutubePublishController controller = new YoutubePublishController(youtubePublishService, historyService);

        var status = new YoutubeConnectionStatusResponse(
            true, true, true, "...1234", "StudioPulse", "http://localhost:8080/api/youtube/oauth/callback"
        );
        when(youtubePublishService.getStatus(userId)).thenReturn(status);
        assertThat(controller.getStatus(principal).getBody()).isEqualTo(status);

        var credsReq = new SaveYoutubeOauthCredentialsRequest("cid", "csec");
        when(youtubePublishService.saveOauthCredentials(userId, credsReq)).thenReturn(status);
        assertThat(controller.saveOauthCredentials(credsReq, principal).getBody()).isEqualTo(status);
        verify(historyService).record(userId, "SETTINGS", "YOUTUBE_CREDENTIALS_SAVED");

        var oauthUrl = new OauthUrlResponse("https://accounts.google.com/o/oauth2/v2/auth");
        when(youtubePublishService.createAuthorizeUrl(userId)).thenReturn(oauthUrl);
        assertThat(controller.createAuthorizeUrl(principal).getBody()).isEqualTo(oauthUrl);

        when(youtubePublishService.handleOauthCallback("code", "state", null))
            .thenReturn("http://localhost:3000/youtube-publish?connected=1");
        var callbackRes = controller.handleOauthCallback("code", "state", null);
        assertThat(callbackRes.getStatusCode()).isEqualTo(HttpStatus.FOUND);
        assertThat(callbackRes.getHeaders().getLocation())
            .isEqualTo(URI.create("http://localhost:3000/youtube-publish?connected=1"));

        when(youtubePublishService.disconnect(userId)).thenReturn(status);
        assertThat(controller.disconnect(principal).getBody()).isEqualTo(status);
        verify(historyService).record(userId, "SETTINGS", "YOUTUBE_DISCONNECTED");

        var live = new LiveYoutubeVideoResponse("vid1", "Title", "Desc", List.of("tag"), "22", "en", "public");
        when(youtubePublishService.fetchLiveVideoSnippet("vid1", userId)).thenReturn(live);
        assertThat(controller.getLiveVideoSnippet("vid1", principal).getBody()).isEqualTo(live);

        var updateReq = new UpdateYoutubeVideoRequest("New Title", "New Desc", List.of("t1"), "22");
        var updateRes = new UpdateYoutubeVideoResponse(
            "vid1", "New Title", "New Desc", List.of("t1"), "22", Instant.now(), "studio", "watch", revisionId
        );
        when(youtubePublishService.updateYoutubeVideo("vid1", updateReq, userId)).thenReturn(updateRes);
        assertThat(controller.updateVideo("vid1", updateReq, principal).getBody()).isEqualTo(updateRes);
        verify(historyService).record(userId, "YOUTUBE", "VIDEO_UPDATED");

        var thumbReq = new ThumbnailUploadRequest("data:image/png;base64,AAAA");
        var thumbRes = new ThumbnailUploadResponse("vid1", Instant.now(), "studio", revisionId);
        when(youtubePublishService.uploadThumbnail("vid1", thumbReq, userId)).thenReturn(thumbRes);
        assertThat(controller.uploadThumbnail("vid1", thumbReq, principal).getBody()).isEqualTo(thumbRes);
        verify(historyService).record(userId, "YOUTUBE", "THUMBNAIL_UPLOADED");

        when(youtubePublishService.rollbackRevision("vid1", revisionId, userId)).thenReturn(updateRes);
        assertThat(controller.rollbackRevision("vid1", revisionId, principal).getBody()).isEqualTo(updateRes);
        verify(historyService).record(userId, "YOUTUBE", "REVISION_ROLLED_BACK");

        var rev = new VideoRevisionResponse(
            revisionId, "vid1", "METADATA", "Old", "New", 10, 1, 20, 2, 10, 1, true, Instant.now(), Instant.now()
        );
        when(youtubePublishService.listRevisions(userId)).thenReturn(List.of(rev));
        assertThat(controller.listRevisions(principal).getBody()).containsExactly(rev);

        when(youtubePublishService.refreshRevisionImpact(revisionId, userId)).thenReturn(rev);
        assertThat(controller.refreshRevisionImpact(revisionId, principal).getBody()).isEqualTo(rev);
    }
}
