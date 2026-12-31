# JavaArena - single-service image (web app + API + built-in Java runner).
# Used for hosting on platforms that build from a Dockerfile, such as Render.
# You do not need Docker on your own computer: the hosting platform builds this.

# ---- 1. Build the web app -------------------------------------------------------
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ENV NODE_OPTIONS=--max-old-space-size=2048
RUN npx vite build

# ---- 2. Runtime: JDK 21 (to compile and run student code) + Python ------------------
# "noble" = Ubuntu 24.04, which ships Python 3.12 (the version this Django release supports).
FROM eclipse-temurin:21-jdk-noble AS app
RUN apt-get update     && apt-get install -y --no-install-recommends python3 python3-venv time procps     && rm -rf /var/lib/apt/lists/*     && useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin sandbox
# MALLOC_ARENA_MAX stops the C allocator reserving a separate memory pool for every server thread.
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1     DEBUG=False RUNNER_MODE=local FRONTEND_DIST=/app/frontend/dist MALLOC_ARENA_MAX=2
# Speed: build the always-running compiler and prepare Java's startup data once, here.
COPY backend/submissions/java/ /tmp/javaarena-java/
RUN sh /tmp/javaarena-java/build.sh /opt/javaarena && rm -rf /tmp/javaarena-java
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN python3 -m venv /opt/venv && pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=web /web/dist /app/frontend/dist
# Smaller downloads: a compressed copy of every web file, made once here.
RUN python -m whitenoise.compress --quiet /app/frontend/dist
# Student programs run as the unprivileged "sandbox" user, which must not be able to read the application.
RUN SECRET_KEY=build-only python manage.py collectstatic --noinput     && chmod -R o-rwx /app/backend
EXPOSE 10000
CMD ["sh", "/app/backend/start.sh"]
