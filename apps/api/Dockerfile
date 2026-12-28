# Maven and the libraries from an earlier build: maven.zip and repository/. Empty, unless the build is
# given a folder with --build-context downloads=<folder>, as CI does (infra/README.md).
FROM scratch AS downloads

# Everything Maven downloads, itself included, is fetched here and nowhere else.
FROM eclipse-temurin:21.0.13.1_2-jdk@sha256:a23dfdaf46f0fed2a5332565fe504fc02cfe0149ca68f6a58722ab96020cf68d AS fetch
# For the zip with Maven.
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
COPY .mvn .mvn
COPY image/fetch-maven.sh pom.xml ./
# Mounted and not copied, so nothing else in the folder can end up in a layer.
RUN --mount=type=bind,from=downloads,target=/downloads ./fetch-maven.sh /downloads /fetched

# What the next build can be given. Only built on its own, to fill the folder.
FROM scratch AS maven-downloads
COPY --from=fetch /fetched /

# Build stage: compile and package the API.
FROM fetch AS build
COPY src src
# Offline, so a download that is missing above fails here every time and not only now and then.
RUN /opt/maven/bin/mvn -B -q -o -Dmaven.repo.local=/fetched/repository package -DskipTests

# Runtime stage: JRE only, running as a non-root user.
FROM eclipse-temurin:21.0.13.1_2-jre@sha256:29a28010cbba870b62ada5c495c258393aef8476c9ba886059de4901024bbd6b
RUN useradd --system --uid 1001 app
WORKDIR /app
COPY --from=build /workspace/target/api-*.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
