FROM node:24-alpine AS web-build
WORKDIR /app/web
COPY shared/ /app/shared/
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
COPY shared/ ./shared/
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev
COPY server/ ./server/
COPY --from=web-build /app/web/dist ./web/dist
RUN mkdir -p /app/server/data /app/server/uploads
EXPOSE 4000
CMD ["node", "server/src/index.js"]
