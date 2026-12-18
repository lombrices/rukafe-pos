FROM node:22-bookworm-slim
WORKDIR /app
COPY . .
ARG API_INTERNAL_URL=http://localhost:3001
ENV API_INTERNAL_URL=$API_INTERNAL_URL
RUN npm ci && npm run build -w frontend
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["npm", "run", "start", "-w", "frontend"]
