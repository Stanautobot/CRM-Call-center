# syntax=docker/dockerfile:1
# Produktions-Image der CRM: Next.js standalone, Prisma-Migrationen beim Start.
# Bauen:   docker compose -f docker-compose.prod.yml --env-file .env.production build
# Optional hinter einem TLS-Proxy: CA als Build-Secret „ca“ übergeben
#   docker build --secret id=ca,src=/pfad/zur/ca.crt .

FROM node:22-bookworm-slim AS base
WORKDIR /app
COPY deploy/build-env.sh /usr/local/bin/build-env
RUN --mount=type=secret,id=ca,required=false,mode=0444 . build-env \
 && apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* /etc/apt/apt.conf.d/99build-ca
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN --mount=type=secret,id=ca,required=false,mode=0444 . build-env && npm ci

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV BUILD_STANDALONE=1
RUN --mount=type=secret,id=ca,required=false,mode=0444 . build-env && npx prisma generate && npx next build

FROM base AS run
RUN --mount=type=secret,id=ca,required=false,mode=0444 . build-env && npm install -g prisma@6.19.3 && npm cache clean --force
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/scripts/create-admin.mjs ./scripts/create-admin.mjs
# für scripts/create-admin.mjs (im Standalone-Bundle nicht als eigenes Modul enthalten)
COPY --from=deps --chown=node:node /app/node_modules/bcryptjs ./node_modules/bcryptjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Erst ausstehende Migrationen anwenden, dann starten
CMD ["sh", "-c", "prisma migrate deploy --schema ./prisma/schema.prisma && exec node server.js"]
