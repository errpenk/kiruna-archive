FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.ui.json tsconfig.site.json vite.config.mjs server.ts ./
COPY lib/ lib/
COPY server/ server/
COPY src/ src/
COPY public/vendor/ public/vendor/
COPY public/images/brand/*.svg public/images/brand/
RUN npm run build:code && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
# TypeScript and Vite ran in the build stage. Skip the local CLI's predata hooks.
ENV NODE_ENV=production npm_config_ignore_scripts=true
COPY package.json workspace.html ./
COPY --from=build /app/server.js ./
RUN mkdir -p storage && touch storage/.keep && chown -R node:node storage
COPY --from=build /app/node_modules/ node_modules/
COPY --from=build /app/lib/*.mjs lib/
COPY --from=build /app/server/*.js server/
RUN chown node:node server
COPY scripts/build-js.mjs scripts/data.mjs scripts/
COPY src/index.html src/
COPY --chown=node:node public/ public/
COPY --from=build --chown=node:node /app/public/js/generated/ public/js/generated/

USER node
EXPOSE 3000
# Mounted records are only available once the container starts.
CMD ["sh", "-c", "node scripts/build-js.mjs --server && exec node server.js"]
