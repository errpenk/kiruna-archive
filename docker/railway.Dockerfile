FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig*.json vite.config.mjs server.ts ./
COPY lib/ lib/
COPY server/ server/
COPY scripts/ scripts/
COPY src/ src/
COPY public/ public/
COPY data/ data/
RUN npm run build:server && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY research/requirements.txt research/
RUN python3 -m venv research/.venv \
    && research/.venv/bin/pip install --no-cache-dir -r research/requirements.txt
COPY research/prepare_model.py research/
RUN research/.venv/bin/python research/prepare_model.py
COPY research/*.py research/
COPY package.json workspace.html ./
COPY --from=build /app/server.js ./
COPY --from=build /app/node_modules/ node_modules/
COPY --from=build /app/lib/*.mjs lib/
COPY --from=build /app/server/*.js /app/server/index.template.html server/
COPY --from=build /app/data/ data/
COPY --from=build --chown=node:node /app/public/ public/
COPY scripts/start-research.mjs scripts/
RUN mkdir -p storage && chown node:node storage
ENV NODE_ENV=production ARCHIVE_BIND_HOST=0.0.0.0
USER node
CMD ["node", "scripts/start-research.mjs"]
