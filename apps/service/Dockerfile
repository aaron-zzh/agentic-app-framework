# ── 构建阶段 ────────────────────────────────────────────
FROM bellsoft/liberica-openjdk-alpine:25 AS builder
WORKDIR /build

COPY . .
RUN chmod +x mvnw
RUN --mount=type=cache,target=/root/.m2 \
    ./mvnw package -DskipTests -q

# ── 运行阶段 ────────────────────────────────────────────
# 基于 glibc 的 Temurin JRE（Ubuntu）：导出讲解视频要用带 libass 的 ffmpeg、中文字体与 fontconfig（AAF-144），
# 这些包在 Ubuntu 源中齐全；musl 镜像缺少且难以验证
FROM eclipse-temurin:25-jre AS runner
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg fonts-noto-cjk fontconfig \
    && rm -rf /var/lib/apt/lists/* \
    && fc-cache -f

COPY --from=builder /build/aaf-api/target/aaf-api-*-exec.jar app.jar

RUN mkdir -p /data/files

EXPOSE 8080

ENTRYPOINT ["java", \
  "-XX:+UseContainerSupport", \
  "-XX:InitialRAMPercentage=25.0", \
  "-XX:MaxRAMPercentage=75.0", \
  "-XX:+UseG1GC", \
  "-XX:MaxGCPauseMillis=200", \
  "-XX:+HeapDumpOnOutOfMemoryError", \
  "-XX:HeapDumpPath=/tmp/heap-dumps", \
  "-XX:+ExitOnOutOfMemoryError", \
  "-Djava.awt.headless=true", \
  "-Dfile.encoding=UTF-8", \
  "-Duser.timezone=Asia/Shanghai", \
  "-Djava.security.egd=file:/dev/./urandom", \
  "-jar", "app.jar"]
