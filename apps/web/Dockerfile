FROM node:22-alpine AS dependencies

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --workspace=@agentsphere/web --include-workspace-root --include=dev


FROM node:22-alpine AS builder

WORKDIR /app

ARG NEXT_PUBLIC_API_URL=http://localhost:4401/api/v1

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=dependencies /app/node_modules ./node_modules

COPY package.json package-lock.json ./
COPY apps/web ./apps/web

RUN npm run build --workspace=@agentsphere/web


FROM node:22-alpine AS runtime

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=13300
ENV HOSTNAME=0.0.0.0

WORKDIR /app

RUN apk add --no-cache tini \
    && addgroup -S -g 10001 appgroup \
    && adduser -S -u 10001 -G appgroup appuser

COPY --from=builder --chown=appuser:appgroup /app/apps/web/.next/standalone ./

COPY --from=builder --chown=appuser:appgroup \
    /app/apps/web/.next/static \
    ./apps/web/.next/static

USER appuser

EXPOSE 13300

ENTRYPOINT ["/sbin/tini", "--"]

CMD ["node", "apps/web/server.js"]
