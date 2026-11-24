# Stage 1: build the React app into static files. Node is only needed here.
FROM node:22-alpine AS build
WORKDIR /console
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build


# Stage 2: nginx serves the build and proxies the engine's paths to Django.
# The config comes from ops/: compose passes that folder in as the "ops" build context.
# Without compose: docker build --build-context ops=../ops .
FROM nginx:stable-alpine
COPY --from=ops nginx/console.conf /etc/nginx/conf.d/default.conf
COPY --from=build /console/dist /usr/share/nginx/html
EXPOSE 80
