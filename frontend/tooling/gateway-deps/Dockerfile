FROM node:24.11.1-bookworm-slim
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
CMD ["node", "/workspace/tooling/frontend-gateway.mjs"]
