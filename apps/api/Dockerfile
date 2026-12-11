FROM node:22-alpine AS dependencies

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --workspace=@agentsphere/api --include-workspace-root


FROM node:22-alpine AS builder

WORKDIR /app

COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY apps/api ./apps/api

RUN npm run db:generate --workspace=@agentsphere/api
RUN npm run build --workspace=@agentsphere/api


FROM node:22-alpine AS runtime

ENV NODE_ENV=production
ENV API_PORT=4401
ENV NODE_OPTIONS=--enable-source-maps

WORKDIR /app

RUN apk add --no-cache tini \
    && mkdir -p /app/storage/knowledge \
    && chown -R node:node /app

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder --chown=node:node /app/apps/api/docs ./apps/api/docs

WORKDIR /app/apps/api

USER node

EXPOSE 4401

ENTRYPOINT ["/sbin/tini", "--"]

CMD ["node", "dist/server.js"]
