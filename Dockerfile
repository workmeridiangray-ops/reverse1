# syntax=docker/dockerfile:1
FROM node:22-slim AS build
WORKDIR /srv/forgeline
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim AS run
WORKDIR /srv/forgeline
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
RUN apt-get update && apt-get install -y --no-install-recommends postgresql && rm -rf /var/lib/apt/lists/*
COPY --from=build /srv/forgeline/.next/standalone ./
COPY --from=build /srv/forgeline/.next/static ./.next/static
COPY --from=build /srv/forgeline/db ./db
COPY --from=build /srv/forgeline/scripts ./scripts
COPY --from=build /srv/forgeline/node_modules/pg ./node_modules/pg
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "scripts/start.sh"]
