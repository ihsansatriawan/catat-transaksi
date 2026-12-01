FROM node:22-alpine

# Match the pnpm that produced pnpm-lock.yaml.
RUN npm install -g pnpm@11.24.0

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN pnpm build

ENV NODE_ENV=production

# One long-running process (ADR 0002): no webhook, no database, one instance only.
CMD ["node", "dist/index.js"]
