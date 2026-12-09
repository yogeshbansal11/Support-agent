# One small image that serves the API and the website.
# Needs these settings where it runs: MONGODB_URI, JWT_SECRET, GEMINI_API_KEY (and PORT if the host sets one).

# 1. Build the website, then drop the build-only packages.
FROM node:22-slim AS build
WORKDIR /app
# mongodb-memory-server is only for tests and the demo: don't download MongoDB into the image.
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# 2. Run it.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/src ./src
COPY --from=build /app/help ./help
COPY --from=build /app/web/dist ./web/dist
USER node
EXPOSE 4000
CMD ["node", "src/server.js"]
