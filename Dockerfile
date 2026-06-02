# Use official Node.js runtime as parent image
FROM node:20-alpine

# Set working directory inside container
WORKDIR /usr/src/app

# Copy package metadata files
COPY package*.json ./

# Install production-only dependencies
RUN npm ci --only=production

# Copy remaining source code files
COPY . .

# Expose server port
EXPOSE 3000

# Set production environment variables
ENV NODE_ENV=production

# Start application server
CMD [ "node", "server.js" ]
