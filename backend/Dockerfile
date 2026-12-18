FROM node:22-bookworm-slim
WORKDIR /app
COPY . .
RUN npm ci && npm run build -w backend
ENV NODE_ENV=production PORT=3001
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e 'fetch("http://127.0.0.1:3001/api/v1/health").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'
CMD ["npm", "run", "start", "-w", "backend"]
