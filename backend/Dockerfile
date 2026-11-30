FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm i tsx typescript
COPY tsconfig.json ./
COPY src ./src
COPY db ./db
ENV NODE_ENV=production PORT=9532
EXPOSE 9532
CMD ["npx", "tsx", "src/server.ts"]
