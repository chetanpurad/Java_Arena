# Sandbox image used for every Java compilation / execution.
# Build:  docker build -t javaarena-sandbox:java21 runner/sandbox
# Use a different Java release with:  --build-arg JAVA_VERSION=17 -t javaarena-sandbox:java17
ARG JAVA_VERSION=21
FROM eclipse-temurin:${JAVA_VERSION}-jdk

# GNU time gives wall-clock time and peak memory for each run.
RUN apt-get update \
    && apt-get install -y --no-install-recommends time \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin sandbox \
    && mkdir /work && chown sandbox /work

USER 10001:10001
WORKDIR /work
CMD ["sleep", "60"]
