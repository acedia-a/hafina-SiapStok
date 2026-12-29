# Tahap 1: build halaman web
FROM node:22-bookworm-slim AS web
WORKDIR /app/frontend-app
COPY frontend-app/package.json frontend-app/package-lock.json ./
RUN npm ci
COPY frontend-app/ ./
RUN npm run build

# Tahap 2: gateway Node + backend Python dalam satu image, satu port publik
FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-venv \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.txt backend/
RUN python3 -m venv backend/.venv && backend/.venv/bin/pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/
COPY frontend-app/package.json frontend-app/api-server.js frontend-app/start.js frontend-app/
COPY frontend-app/server/ frontend-app/server/
COPY frontend-app/seed/ frontend-app/seed/
COPY --from=web /app/frontend-app/dist frontend-app/dist
RUN mkdir -p backend/data frontend-app/data && chown -R node:node backend/data frontend-app/data
USER node
ENV PORT=3000
EXPOSE 3000
CMD ["node", "frontend-app/start.js"]
