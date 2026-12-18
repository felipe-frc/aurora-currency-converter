# syntax=docker/dockerfile:1

FROM node:24-alpine AS build
WORKDIR /workspace/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
COPY backend/src/Aurora.Application/Observatory/Data/world-countries.json /workspace/backend/src/Aurora.Application/Observatory/Data/world-countries.json

ARG VITE_PLATFORM_API_URL=http://localhost:8080
ENV VITE_PLATFORM_API_URL=${VITE_PLATFORM_API_URL}
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/frontend/dist /usr/share/nginx/html

EXPOSE 8080
