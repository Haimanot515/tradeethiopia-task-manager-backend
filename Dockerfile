# ============================================================
# TradeEthiopia Task Manager - NestJS API image
# Real MONGODB_URI, JWT secret and SMTP credentials come from the
# environment at container start (host env vars / .env), never from
# this Dockerfile.
# ============================================================

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY --from=builder /app/dist ./dist

USER node
EXPOSE 4000
CMD ["sh", "-c", "if [ -f dist/src/main.js ]; then node dist/src/main.js; else node dist/main.js; fi"]
