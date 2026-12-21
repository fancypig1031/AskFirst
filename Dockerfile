FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY src ./src
COPY public ./public
COPY index.html tsconfig.json ./
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server.mjs ./
ENV HOST=0.0.0.0 PORT=4173
EXPOSE 4173
USER node
CMD ["node","server.mjs"]
