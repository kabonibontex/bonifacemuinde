FROM maven:3.9.9-eclipse-temurin-21-jammy AS build
WORKDIR /app
RUN apt-get update \
    && apt-get upgrade -y \
    && rm -rf /var/lib/apt/lists/*

COPY backend/pom.xml backend/mvnw backend/mvnw.cmd /app/backend/
COPY backend/.mvn /app/backend/.mvn
WORKDIR /app/backend
RUN chmod +x mvnw
RUN ./mvnw -q -DskipTests dependency:go-offline

COPY backend/src /app/backend/src
RUN ./mvnw -DskipTests clean package

FROM eclipse-temurin:21-jre-jammy
WORKDIR /app
RUN apt-get update \
    && apt-get upgrade -y \
    && rm -rf /var/lib/apt/lists/*
ENV PORT=8080
COPY --from=build /app/backend/target/backend-0.0.1-SNAPSHOT.jar /app/app.jar
EXPOSE 8080
CMD ["sh", "-c", "java -Dserver.port=${PORT} -jar /app/app.jar"]
