# Build the app with Node, then serve it with nginx.
# It starts with no keys and no .env file.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginx:1.29-alpine
# The image fills in this template at start-up, substituting only GEMINI_ variables.
ENV NGINX_ENVSUBST_FILTER=^GEMINI_ GEMINI_API_KEY=""
COPY docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
