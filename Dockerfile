FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json *.mjs ./
COPY src ./src
COPY web ./web
COPY tests ./tests
COPY fixtures ./fixtures
RUN node build.mjs && node tests/check.mjs && node tests/test-view.mjs && node tests/providers.mjs && node tests/independent.mjs && node tests/simulation.mjs && node tests/dynamic.mjs && mkdir -p /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=4188 DATA_DIR=/data SYNC_MINUTES=5
USER node
EXPOSE 4188
VOLUME ["/data"]
HEALTHCHECK --interval=60s --timeout=10s --start-period=45s CMD ["node","health.mjs"]
CMD ["node","start.mjs"]
