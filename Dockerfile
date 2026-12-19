# Use official Node.js runtime as parent image
FROM node:20-alpine

# Set working directory inside container
WORKDIR /usr/src/app

# Copy package metadata files
COPY package*.json ./

# Install production-only dependencies
RUN npm ci --omit=dev && npm cache clean --force

# Copy remaining source code files with non-root ownership
COPY --chown=node:node . .

# Run as non-root user for container hardening
USER node

# Expose server port
EXPOSE 3000

# Set production environment variables
ENV NODE_ENV=production

# Start application server
CMD [ "node", "server.js" ]
