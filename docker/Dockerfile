FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json* bun.lock* ./
RUN npm install --omit=dev

COPY backend ./backend
COPY frontend ./frontend

RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "backend/server.js"]
