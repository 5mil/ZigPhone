FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
RUN npm install

COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV ZIGLINE_DATA_DIR=/app/data

COPY package.json ./
RUN npm install --omit=dev && mkdir -p /app/data && chown -R node:node /app/data

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.js ./server.js

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
