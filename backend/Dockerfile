FROM eclipse-temurin:25-jdk-jammy AS builder
WORKDIR /workspace

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl unzip \
    && rm -rf /var/lib/apt/lists/*

COPY .mvn .mvn
COPY mvnw pom.xml lombok.config ./
RUN chmod +x mvnw && ./mvnw dependency:resolve dependency:resolve-plugins -B

COPY src src
RUN ./mvnw package -DskipTests -B

FROM eclipse-temurin:25-jre-jammy AS runtime
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl ffmpeg python3 \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && curl --proto '=https' --tlsv1.2 -fsSL -o /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
    && chmod 0755 /usr/local/bin/yt-dlp \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system studiopulse \
    && useradd --system --gid studiopulse --create-home studiopulse

COPY --from=builder /workspace/target/*.jar /app/app.jar
RUN mkdir -p /app/data/shorts-clips && chown -R studiopulse:studiopulse /app

USER studiopulse
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS http://localhost:8080/actuator/health || exit 1

ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
