export type SourceType = "TEXT" | "YOUTUBE_URL" | "CHANNEL_AUDIT" | "THUMBNAIL";
export type GenerationRunType =
  | "PUBLISHING_KIT"
  | "YOUTUBE_URL"
  | "CHANNEL_AUDIT"
  | "THUMBNAIL_CRITIQUE"
  | "SECTION_REGEN"
  | "TAG_EXTRACTION";

export type SectionType = "TITLES" | "DESCRIPTION" | "SHORTS" | "HOOKS";
export type ModifierType = "DEFAULT" | "PUNCHIER" | "SHORTER" | "MORE_TECHNICAL";

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  youtubeChannelUrl?: string | null;
  onboardingCompleted?: boolean;
  createdAt: string;
}

export interface HistoryEventResponse {
  id: string;
  category: string;
  action: string;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  refreshToken: string;
  tokenType: string;
  expiresInMs: number;
  refreshExpiresInMs: number;
  user: UserSummary;
}

export interface ApiKeyStatusResponse {
  hasByokKey: boolean;
  maskedKey: string | null;
  serverFallbackAvailable: boolean;
  dailyFreeRunsUsed: number;
  dailyFreeRunsLimit: number;
  quotaResetDate: string;
}

export interface ProjectResponse {
  id: string;
  title: string;
  description: string | null;
  sourceType: SourceType;
  youtubeUrl: string | null;
  defaultTone: string;
  defaultAudience: string;
  generationCount: number;
  totalTokensUsed: number;
  totalEstimatedCostUsd: number;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardStatsResponse {
  totalProjects: number;
  totalGenerations: number;
  totalTokensUsed: number;
  totalEstimatedCostUsd: number;
  cacheHits: number;
  cacheHitRatePercent: number;
}

export interface ExtractedContextDto {
  coreTopic: string;
  keyFacts: string[];
  entities: string[];
  rawTimestamps: string[];
}

export interface RankedTitleDto {
  title: string;
  retentionScore: number;
  rationale: string;
}

export interface ChapterItemDto {
  timestamp: string;
  title: string;
  summary: string;
}

export interface ShortsClipDto {
  timeRange: string;
  title: string;
  hookLine: string;
  verticalCropNotes: string;
  onScreenText: string;
}

export interface SocialHookDto {
  platform: string;
  hook: string;
  cta: string;
}

export interface ThumbnailCritiqueDto {
  mobileLegibilityScore: number;
  visualClutterScore: number;
  focalContrastScore: number;
  curiosityGapScore: number;
  overallScore: number;
  redundantTextWarnings: string[];
  recommendations: string[];
  summary: string;
}

export interface TitleUpgradeDto {
  currentTitle: string;
  upgradedTitle: string;
  reason: string;
}

export interface InteractionBoosterDto {
  tactic: string;
  templateOrExample: string;
  expectedImpact: string;
}

export interface ChannelProfileUpdatesDto {
  suggestedBannerTagline: string;
  updatedAboutBio: string;
  channelKeywords: string[];
  recommendedCadence: string;
}

export interface VideoIdeaDto {
  title: string;
  hook: string;
  format: string;
  whyItEngages: string;
}

export interface GrowthPlaybookDto {
  increaseViewsIdeas: string[];
  increaseLikesIdeas: string[];
  increaseSubscribersIdeas: string[];
}

export interface ChannelVideoDto {
  videoId: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  publishedAt: string;
  views: number;
  ratingAverage: number;
  ratingCount: number;
  descriptionSnippet: string;
  shortVideo: boolean;
  titleLength: number;
  durationSeconds?: number;
  commentsCount?: number;
  watchTimeMinutes?: number;
  avgViewDurationSeconds?: number;
  subscribersGained?: number;
  hasCaptions?: boolean;
  transcriptPreview?: string;
  liveBroadcast?: boolean;
  liveBroadcastStatus?: string;
  actualStartTime?: string;
  actualEndTime?: string;
  scheduledStartTime?: string;
  concurrentViewers?: number;
}

export interface ChannelSnapshotDto {
  channelId: string | null;
  channelTitle: string;
  channelUrl: string;
  avatarUrl: string | null;
  subscriberText: string | null;
  channelDescription: string | null;
  videoCount: number;
  totalViews: number;
  averageViews: number;
  medianViews: number;
  maxViews: number;
  topVideoTitle: string;
  averageDaysBetweenUploads: number;
  shortsCount: number;
  longFormCount: number;
  videos: ChannelVideoDto[];
  oauthAnalyticsSynced?: boolean;
  totalWatchTimeHours?: number;
  avgViewDurationSeconds?: number;
  totalSubscribersGained?: number;
  channelTotalViews?: number;
  totalLikes?: number;
  totalComments?: number;
  estimatedRevenueUsd?: number;
  revenueSynced?: boolean;
}

export interface ChannelAuditDto {
  channelName: string;
  detectedNiche: string;
  overallHealthScore: number;
  engagementScore: number;
  packagingScore: number;
  consistencyScore: number;
  whatIsWorking: string[];
  criticalGaps: string[];
  titleUpgrades: TitleUpgradeDto[];
  interactionBoosters: InteractionBoosterDto[];
  profileUpdates: ChannelProfileUpdatesDto;
  nextVideoIdeas: VideoIdeaDto[];
  growthPlaybook?: GrowthPlaybookDto | null;
  executiveSummary: string;
}

export interface PublishingKitDto {
  seoTitles: RankedTitleDto[];
  seoDescription: string;
  chapters: ChapterItemDto[];
  shortsClips: ShortsClipDto[];
  tags: string[];
  socialHooks: SocialHookDto[];
  primaryCategory: string;
  targetKeywords: string[];
  criticSummary: string;
  thumbnailCritique: ThumbnailCritiqueDto | null;
}

export interface GenerationRunResponse {
  id: string;
  projectId: string;
  parentRunId: string | null;
  runType: GenerationRunType;
  inputPayload: string;
  modelUsed: string;
  tone: string | null;
  extractedContext: ExtractedContextDto | null;
  publishingKit: PublishingKitDto | null;
  channelAudit: ChannelAuditDto | null;
  channelSnapshot: ChannelSnapshotDto | null;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
  estimatedCostUsd: number;
  cacheHit: boolean;
  createdAt: string;
}

export interface ModelOption {
  id: string;
  label: string;
  tier: string;
  description: string;
}

export interface AiStatusResponse {
  configured: boolean;
  primaryModel: string;
  fastModel: string;
  models: ModelOption[];
}

export interface YoutubeConnectionStatusResponse {
  connected: boolean;
  oauthConfigured: boolean;
  hasCustomClientCredentials: boolean;
  customClientIdMasked: string | null;
  connectedChannelTitle: string | null;
  redirectUri: string;
}

export interface InstagramConnectionStatusResponse {
  connected: boolean;
  oauthConfigured: boolean;
  serverDefaultAvailable: boolean;
  appIdMasked: string | null;
  configId: string | null;
  connectedUsername: string | null;
  igUserId: string | null;
  redirectUri: string;
}

export interface UploadedInstagramReelResult {
  mediaId: string;
  permalink: string;
}

export interface InstagramMediaItemDto {
  id: string;
  caption: string;
  mediaType: string;
  mediaProductType: string;
  permalink: string;
  thumbnailUrl: string | null;
  timestamp: string;
  likeCount: number | null;
  commentsCount: number | null;
  playsCount: number | null;
}

export interface InstagramOverviewResponse {
  connected: boolean;
  igUserId: string | null;
  username: string | null;
  profileName: string | null;
  profilePictureUrl: string | null;
  followersCount: number | null;
  followsCount: number | null;
  mediaCount: number | null;
  totalReelsPublishedFromStudio: number;
  totalRecentLikes: number;
  totalRecentComments: number;
  totalRecentPlays: number;
  recentMedia: InstagramMediaItemDto[];
  note: string | null;
}

export interface YoutubeAutoReplySettingsResponse {
  enabled: boolean;
  instructions: string;
  lastCheckedAt: string | null;
  totalReplies: number;
  failedReplies: number;
}

export interface YoutubeAutoReplyScanResultResponse {
  checkedComments: number;
  repliedCount: number;
  skippedCount: number;
  failedCount: number;
  lastCheckedAt: string | null;
}

export interface YoutubeRecentCommentItem {
  commentId: string;
  videoId: string;
  videoTitle: string;
  authorDisplayName: string;
  likeCount: number;
  text: string;
  publishedAt: string;
  alreadyRepliedByOwner: boolean;
  attemptStatus: "NONE" | "REPLIED" | "SKIPPED" | "FAILED" | "PROCESSING";
}

export interface YoutubeAutoReplyPreviewResponse {
  replyText: string;
  skipped: boolean;
  reason: string | null;
}

export interface OauthUrlResponse {
  authorizeUrl: string;
}

export interface LiveYoutubeVideoResponse {
  videoId: string;
  title: string;
  description: string;
  tags: string[];
  categoryId: string;
  defaultLanguage: string | null;
  privacyStatus: string;
  views?: number;
  likes?: number;
}

export interface UpdateYoutubeVideoResponse {
  videoId: string;
  title: string;
  description: string;
  tags: string[];
  categoryId: string;
  updatedAt: string;
  youtubeStudioUrl: string;
  watchUrl: string;
  revisionId?: string;
}

export interface ThumbnailUploadResponse {
  videoId: string;
  uploadedAt: string;
  youtubeStudioUrl: string;
  revisionId: string;
}

export interface VideoRevisionResponse {
  id: string;
  videoId: string;
  actionType: string;
  previousTitle: string | null;
  newTitle: string | null;
  viewsBefore: number;
  likesBefore: number;
  viewsLatest: number;
  likesLatest: number;
  viewsDelta: number;
  likesDelta: number;
  rollbackAvailable: boolean;
  createdAt: string;
  metricsUpdatedAt: string | null;
}

export interface AiJobStatusResponse {
  jobId: string;
  userId: string;
  projectId: string;
  status: "QUEUED" | "RUNNING" | "DONE" | "FAILED";
  stage: string;
  run: GenerationRunResponse | null;
  errorMessage: string | null;
  updatedAt: string;
}

export interface ThumbnailConceptDto {
  conceptName: string;
  overlayText: string;
  badgeText: string;
  focalSubject: string;
  colorPaletteHex: string;
  accentColorHex: string;
  compositionGuide: string;
  engagementRationale: string;
  imagePrompt: string;
}

export interface ThumbnailRecommendationResponse {
  videoId: string;
  videoTitle: string;
  currentThumbnailUrl: string;
  analyzedWithVision: boolean;
  overallScore: number;
  mobileLegibilityScore: number;
  visualClutterScore: number;
  focalContrastScore: number;
  curiosityGapScore: number;
  redundantTextWarnings: string[];
  updateRecommendations: string[];
  engagementBoosters: string[];
  summary: string;
  concepts: ThumbnailConceptDto[];
  modelUsed: string;
  latencyMs: number;
}

export interface GeneratedThumbnailImageResponse {
  videoId: string;
  imageDataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  generatorEngine: string;
  modelUsed: string;
  note: string;
}

export type QueuedShortStatus = "READY" | "SCHEDULED" | "POSTED";
export type ShortCutMode = "SINGLE" | "MIX";
export type ShortEditStyle =
  | "AUTO"
  | "VIRAL_HYPE"
  | "GAMING_ADRENALINE"
  | "CINEMATIC_EPIC"
  | "CRISP_TUTORIAL";

export interface TimedCaptionBeatDto {
  startSeconds: number;
  endSeconds: number;
  text: string;
  highlightWord: string;
}

export interface AiEditPlanDto {
  presetName: string;
  hookBannerText: string;
  ctaBannerText: string;
  accentColorHex: string;
  motionCurve: string;
  colorMood: string;
  audioProfile: string;
  transitionStyle: string;
  pacingMultiplier: number;
  trimSilence: boolean;
  progressBar: boolean;
  aiRationale: string;
  captionBeats: TimedCaptionBeatDto[];
}

export interface BatchEnhanceShortsResponse {
  totalShorts: number;
  enhancedPlanCount: number;
  reRenderedClipCount: number;
  pendingVideoCutCount: number;
  shorts: QueuedShortResponse[];
}

export interface QueuedShortResponse {
  id: string;
  projectId: string;
  sourceVideoId: string;
  sourceVideoTitle: string;
  sourceVideoUrl: string;
  sourceThumbnailUrl: string | null;
  sourceDurationSeconds: number;
  cutMode: ShortCutMode;
  clipTimeRange: string;
  clipSegments: string[];
  clipDurationSeconds: number;
  shortTitle: string;
  hookLine: string;
  onScreenText: string;
  verticalCropNotes: string;
  shortsCaption: string;
  hashtags: string[];
  crispScore: number;
  scriptBeats: string | null;
  status: QueuedShortStatus;
  scheduledFor: string | null;
  autoCreated: boolean;
  publishedYoutubeVideoId: string | null;
  publishedYoutubeUrl: string | null;
  publishedInstagramMediaId: string | null;
  publishedInstagramUrl: string | null;
  cutClipStatus: "PENDING" | "CUTTING" | "READY" | "FAILED";
  cutClipReady: boolean;
  cutClipUrl: string | null;
  cutClipError: string | null;
  createdAt: string;
  updatedAt: string;
  editStyle?: string;
  aiEditNotes?: string | null;
  editPlan?: AiEditPlanDto | null;
}

export interface PostProgressResponse {
  status: "IDLE" | "UPLOADING" | "COMPLETE" | "FAILED";
  percent: number;
}

export interface SyncNewLongUploadsResponse {
  createdCount: number;
  skippedExistingCount: number;
  createdShorts: QueuedShortResponse[];
}
