# Web app (Next.js). Build: docker build -t presence-web .
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app ./
EXPOSE 3000
# Applies pending migrations, then serves.
CMD ["sh", "-c", "npm run db:migrate && npx next start -p ${PORT}"]
