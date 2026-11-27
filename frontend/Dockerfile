# 1) сборка: npm ci + vite build
FROM node:24-alpine AS build

WORKDIR /app

ENV HUSKY=0
COPY package.json package-lock.json ./
# Husky отключён; необходимые install-скрипты зависимостей выполняются.
RUN npm ci --no-audit --no-fund

COPY . .

RUN npm run build

# 2) раздача готовых файлов через nginx
FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
