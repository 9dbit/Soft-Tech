FROM node:24-bookworm-slim
LABEL org.opencontainers.image.title="XDPLAY Provider Core"
LABEL org.opencontainers.image.vendor="XDPLAY"
WORKDIR /app
COPY package.json ./
COPY . .
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["node", "server.mjs"]
