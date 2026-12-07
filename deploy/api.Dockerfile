# syntax=docker/dockerfile:1
# Mini ERP API production image (PROD2). Build context: repository root.
FROM node:22-slim AS build
RUN npm install -g pnpm@12.14.0
WORKDIR /src
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter api
COPY apps/api apps/api
RUN pnpm --filter api build \
 && pnpm --filter api deploy --prod --legacy /out \
 && cd /out/dist \
 # Tests, Test/demo fixtures and their helpers never ship (they also refuse any database but mini_erp_test).
 && rm -rf *.spec.* test-*.* oa3-test-locks.* database/*.spec.* database/test-fixture.* database/seed-demo.* database/seed-catalog.* \
 && find . -name '*.spec.*' -delete

FROM node:22-slim
ENV NODE_ENV=production API_PORT=3100 DOSSIER_STORAGE_DIR=/data/dossiers
WORKDIR /app
COPY --from=build --chown=root:root /out/package.json ./
COPY --from=build --chown=root:root /out/node_modules ./node_modules
COPY --from=build --chown=root:root /out/dist ./dist
RUN mkdir -p /data/dossiers && chown node:node /data/dossiers && chmod 700 /data/dossiers
USER node
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3100/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.js"]
