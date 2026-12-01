FROM node:24-bookworm-slim
LABEL org.opencontainers.image.title="XDPLAY Development Dashboard"
LABEL org.opencontainers.image.vendor="XDPLAY"
WORKDIR /app
COPY development ./development
COPY sdk ./sdk
COPY public/Minecraft.woff2 ./public/Minecraft.woff2
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["node", "development/server.mjs"]
