# 1) сборка: npm ci + vite build
FROM node:24-alpine AS build

WORKDIR /app

ENV HUSKY=0
COPY package.json package-lock.json ./
# Husky отключён; необходимые install-скрипты зависимостей выполняются.
RUN npm ci --no-audit --no-fund

COPY . .

# переменные VITE_* вшиваются в сборку, поэтому передаются при build
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_API_URL=http://localhost:8000
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY \
    VITE_API_URL=$VITE_API_URL

RUN npm run build

# 2) раздача готовых файлов через nginx
FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
