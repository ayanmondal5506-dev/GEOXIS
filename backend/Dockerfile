# Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved.
FROM maven:3.9-eclipse-temurin-21-alpine AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B clean package -DskipTests

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup -S geoxis && adduser -S geoxis -G geoxis
COPY --from=build --chown=geoxis:geoxis /app/target/geoxis-backend-0.1.0.jar app.jar
USER geoxis:geoxis
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 \
  CMD wget -q --spider http://localhost:8080/actuator/health || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
