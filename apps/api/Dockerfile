# Build stage: compile and package the API with the Maven wrapper.
FROM eclipse-temurin:21.0.13.1_2-jdk@sha256:a23dfdaf46f0fed2a5332565fe504fc02cfe0149ca68f6a58722ab96020cf68d AS build
# Without unzip the Maven wrapper downloads the .tar.gz distribution, which does not match the
# .zip checksum in maven-wrapper.properties.
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
COPY .mvn .mvn
COPY mvnw pom.xml ./
# Everything Maven downloads, itself included, is fetched here. The network can fail, so it gets three
# attempts. -U also asks again for what an earlier attempt did not find.
RUN for attempt in 1 2 3; do \
      ./mvnw -B -q -U dependency:go-offline && exit 0; \
      echo "Attempt $attempt to fetch the dependencies failed"; sleep 10; \
    done; exit 1
COPY src src
# Offline, so a download that is missing above fails here every time and not only now and then.
RUN ./mvnw -B -q -o package -DskipTests

# Runtime stage: JRE only, running as a non-root user.
FROM eclipse-temurin:21.0.13.1_2-jre@sha256:29a28010cbba870b62ada5c495c258393aef8476c9ba886059de4901024bbd6b
RUN useradd --system --uid 1001 app
WORKDIR /app
COPY --from=build /workspace/target/api-*.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
