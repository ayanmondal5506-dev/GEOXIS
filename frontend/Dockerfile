# Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved.
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_API_BASE_URL=
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY docker-entrypoint.sh /usr/local/bin/geoxis-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/geoxis-entrypoint.sh && chmod +x /usr/local/bin/geoxis-entrypoint.sh
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:${PORT:-80}/ || exit 1
ENTRYPOINT ["/usr/local/bin/geoxis-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
