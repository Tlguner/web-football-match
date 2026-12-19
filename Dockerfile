# Stage 1: Install production-only dependencies
FROM node:22-alpine AS deps
WORKDIR /usr/src/app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Stage 2: Minimal, hardened runtime image
FROM node:22-alpine AS runner
WORKDIR /usr/src/app

# Patch OS-level vulnerabilities and remove unused global package managers from runtime
RUN apk update && apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules/npm \
           /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Copy only production dependencies and runtime application files
COPY --from=deps --chown=node:node /usr/src/app/node_modules ./node_modules
COPY --chown=node:node package.json server.js ./
COPY --chown=node:node db ./db
COPY --chown=node:node public ./public

# Run as non-root user
USER node

EXPOSE 3000
ENV NODE_ENV=production

CMD ["node", "server.js"]
