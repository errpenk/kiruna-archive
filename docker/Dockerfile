FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY lib/ lib/
COPY server/ server/
COPY server.js ./
COPY scripts/build-js.mjs scripts/data.mjs scripts/
COPY src/ src/
# The startup build writes HTML, browser bundles and the archive index here.
COPY --chown=node:node public/ public/

USER node
EXPOSE 3000
CMD ["npm", "start"]
