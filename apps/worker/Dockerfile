# Build from monorepo root: docker build -f apps/worker/Dockerfile .
FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc* ./
COPY packages ./packages
COPY apps/worker/package.json ./apps/worker/
RUN pnpm install --frozen-lockfile --filter @plentywise/worker...

FROM deps AS build
COPY tsconfig*.json ./
COPY packages ./packages
COPY apps/worker ./apps/worker
RUN pnpm --filter './packages/*' --if-present build && pnpm --filter @plentywise/worker build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY --from=build /app /app
EXPOSE 3101
CMD ["pnpm", "--filter", "@plentywise/worker", "start:prod"]
