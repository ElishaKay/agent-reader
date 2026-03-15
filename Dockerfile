FROM node:18-bullseye-slim

WORKDIR /app

ENV NODE_ENV=production
ENV PUPPETEER_SKIP_DOWNLOAD=true

COPY package.json package-lock.json ./
RUN npm install --omit=dev

COPY . .

ENTRYPOINT ["node", "src/mcp/server.js"]
