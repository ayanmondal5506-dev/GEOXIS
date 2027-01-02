#!/bin/sh
set -eu

PORT="${PORT:-80}"
export PORT

if [ -n "${BACKEND_URL:-}" ]; then
  PROXY_BLOCK="
    location /api/ {
        proxy_pass ${BACKEND_URL}/api/;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 120s;
    }

    location /ws/ {
        proxy_pass ${BACKEND_URL}/ws/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \"upgrade\";
    }
  "
else
  PROXY_BLOCK="
    location /api/ {
        default_type application/json;
        return 503 '{\"error\":\"Backend service not configured\"}';
    }
  "
fi

export PROXY_BLOCK
envsubst '${PORT} ${PROXY_BLOCK}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf
exec "$@"
