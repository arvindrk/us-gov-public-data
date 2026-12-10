FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
COPY hosted/package.json hosted/
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src/ src/
COPY hosted/tsconfig.json hosted/
COPY hosted/src/ hosted/src/
RUN npm run build && npm run build -w hosted

FROM node:24-slim
WORKDIR /app
COPY package*.json ./
# Without its package.json, npm ci would silently skip the hosted workspace and its dependencies.
COPY hosted/package.json hosted/
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist/ dist/
COPY --from=build /app/hosted/dist/ hosted/dist/
# Schema migrations, so a deployment can migrate its database with this image:
#   docker run --rm --entrypoint node -e DATABASE_URL=... <image> scripts/db-migrate.mjs
COPY migrations/ migrations/
COPY scripts/db-migrate.mjs scripts/
# The MCP Registry listing; a public server serves its Server Card and landing page from it.
COPY server.json ./
# Listening on 0.0.0.0 requires MCP_AUTH_TOKEN (clients send "Authorization: Bearer <token>").
ENV MCP_TRANSPORT=httpStream \
    MCP_HOST=0.0.0.0 \
    MCP_PORT=8080
# The response cache lives in /home/node/.cache. Creating it here, owned by "node", makes a volume
# mounted there (-v us-gov-cache:/home/node/.cache) writable, so the cache survives redeploys.
RUN mkdir -p /home/node/.cache && chown node:node /home/node/.cache
# The commit this image was built from, logged with each tool call (deploy.yml sets it).
ARG SERVER_COMMIT=""
ENV SERVER_COMMIT=$SERVER_COMMIT
# The base image's unprivileged "node" user (numeric, so runAsNonRoot checks can verify it).
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.MCP_PORT || 8080) + '/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# The hosted workspace is preloaded so its setup runs before the server starts.
ENTRYPOINT ["node", "--import", "./hosted/dist/index.js", "dist/server.js"]
