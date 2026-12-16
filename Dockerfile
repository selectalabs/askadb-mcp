# Runs the AskaDB MCP bridge. Without the AskaDB desktop app it still speaks MCP
# and offers one tool, askadb_status, that explains how to connect AskaDB.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
USER node
ENTRYPOINT ["node", "src/bridge.js"]
