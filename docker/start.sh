#!/usr/bin/env bash
set -euo pipefail

BACKEND_DIR="/app/modules/backend/visionfit"
AI_DIR="/app/modules/model_AI/build/visionfit-ai-pro"
LISTEN_PORT="${PORT:-3000}"

# Ensure runtime writable directories exist with proper ownership
mkdir -p \
    "${BACKEND_DIR}/storage/logs" \
    "${BACKEND_DIR}/storage/framework/cache/data" \
    "${BACKEND_DIR}/storage/framework/sessions" \
    "${BACKEND_DIR}/storage/framework/views" \
    "${BACKEND_DIR}/storage/app/private/ai_pose_uploads" \
    "${BACKEND_DIR}/storage/app/public" \
    "${BACKEND_DIR}/bootstrap/cache" \
    "${AI_DIR}/videos/uploads" \
    "${AI_DIR}/reports" \
    "${AI_DIR}/data" \
    "${AI_DIR}/models" \
    "${AI_DIR}/logs" \
    /tmp/Ultralytics \
    /tmp/matplotlib

chown www-data:www-data "${AI_DIR}"
chown -R www-data:www-data \
    "${BACKEND_DIR}/storage" \
    "${BACKEND_DIR}/bootstrap/cache" \
    "${AI_DIR}/videos" \
    "${AI_DIR}/reports" \
    "${AI_DIR}/data" \
    "${AI_DIR}/models" \
    "${AI_DIR}/logs" \
    /tmp/Ultralytics \
    /tmp/matplotlib

# Update Nginx listen port to match $PORT (EthioDeploy defaults to 3000)
sed -i "s/__PORT__/${LISTEN_PORT}/g" /etc/nginx/sites-available/default

# Keep env() calls in controllers working (do NOT run config:cache because PhanTichAiController uses env())
cd "${BACKEND_DIR}"
php artisan config:clear >/dev/null 2>&1 || true
php artisan route:clear >/dev/null 2>&1 || true
php artisan view:clear >/dev/null 2>&1 || true

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
    php artisan migrate --force
fi

echo "[VisionFit] Starting AI Worker (:8001) + PHP-FPM + Nginx (:${LISTEN_PORT})..."
exec /usr/bin/supervisord -c /etc/supervisor/conf.d/visionfit.conf
