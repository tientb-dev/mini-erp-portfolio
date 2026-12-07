# syntax=docker/dockerfile:1
# Mini ERP Web production image (PROD2): static SPA served by Caddy, API reached same-origin under /api.
FROM node:22-slim AS build
RUN npm install -g pnpm@12.14.0
WORKDIR /src
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter web
COPY apps/web apps/web
# Not a secret: the public API path, baked into the bundle.
ENV VITE_API_BASE_URL=/api
RUN pnpm --filter web build

FROM caddy:2-alpine
COPY deploy/web.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/apps/web/dist /srv
EXPOSE 8080
