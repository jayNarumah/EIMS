# Build from monorepo root: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc* ./
COPY packages ./packages
COPY apps/api/package.json ./apps/api/
RUN pnpm install --frozen-lockfile --filter @plentywise/api...

FROM deps AS build
COPY tsconfig*.json ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN pnpm --filter './packages/*' build && pnpm --filter @plentywise/api build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY --from=build /app /app
EXPOSE 3100
CMD ["pnpm", "--filter", "@plentywise/api", "start:prod"]
