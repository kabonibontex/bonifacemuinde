FROM node:20-alpine AS build
WORKDIR /app

COPY frontend/package.json frontend/package-lock.json frontend/pnpm-lock.yaml /app/
RUN if [ -f package-lock.json ]; then npm ci; \
    elif [ -f pnpm-lock.yaml ]; then corepack enable && pnpm i --frozen-lockfile; \
    else npm i; fi

COPY frontend/ /app/
RUN npm run build

FROM node:20-alpine
WORKDIR /app
RUN npm i -g serve
ENV PORT=8080
COPY --from=build /app/dist /app/dist
EXPOSE 8080
CMD ["sh", "-c", "serve -s /app/dist -l ${PORT}"]
