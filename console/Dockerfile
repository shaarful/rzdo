# Stage 1: build the React app into static files. Node is only needed here.
FROM node:22-alpine AS build
WORKDIR /console
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build


# Stage 2: nginx serves the build and proxies the engine's paths to Django.
# The config comes from the repository's nginx/ folder: compose passes it in as the "nginx-conf"
# build context. Without compose: docker build --build-context nginx-conf=../nginx .
FROM nginx:stable-alpine
COPY --from=nginx-conf console.conf /etc/nginx/conf.d/default.conf
COPY --from=build /console/dist /usr/share/nginx/html
EXPOSE 80
