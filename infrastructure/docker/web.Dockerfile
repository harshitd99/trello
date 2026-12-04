FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/types/package.json packages/types/package.json
COPY packages/validation/package.json packages/validation/package.json
RUN corepack prepare pnpm@10.15.0 --activate && pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY packages/types ./packages/types
COPY packages/validation ./packages/validation
COPY apps/web ./apps/web

# Vite variables are embedded into static JS bundles at build time (not runtime container env).
ARG VITE_API_URL=/api/v1
ARG VITE_SOCKET_URL
RUN pnpm --filter @trello/web... build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS production
COPY infrastructure/docker/web.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
