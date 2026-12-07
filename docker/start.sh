
#!/usr/bin/env bash
set -euo pipefail

BACKEND_DIR="/app/modules/backend/visionfit"
AI_DIR="/app/modules/model_AI/build/visionfit-ai-pro"
LISTEN_PORT="${PORT:-3000}"

# 1. Create runtime directories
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

# 2. Set ownership for Laravel
chown -R www-data:www-data \
    "${BACKEND_DIR}/storage" \
    "${BACKEND_DIR}/bootstrap/cache"

# 3. Set ownership for AI Worker
chown -R www-data:www-data \
    "${AI_DIR}/videos" \
    "${AI_DIR}/reports" \
    "${AI_DIR}/data" \
    "${AI_DIR}/models" \
    "${AI_DIR}/logs" \
    /tmp/Ultralytics \
    /tmp/matplotlib

# Ensure www-data can write to AI runtime directories
chmod -R u+rwX \
    "${AI_DIR}/videos" \
    "${AI_DIR}/reports" \
    "${AI_DIR}/data" \
    "${AI_DIR}/models" \
    "${AI_DIR}/logs" \
    /tmp/Ultralytics \
    /tmp/matplotlib

# 4. Check AI Worker write permission
echo "===== AI WORKER PERMISSION CHECK ====="
if su -s /bin/sh www-data -c "touch '${AI_DIR}/videos/.permission_test'"; then
    echo "[OK] AI Worker can write to videos directory"
    rm -f "${AI_DIR}/videos/.permission_test"
else
    echo "[ERROR] AI Worker cannot write to videos directory"
    ls -ld "${AI_DIR}" "${AI_DIR}/videos" "${AI_DIR}/videos/uploads"
    exit 1
fi

# 5. Configure Nginx port
sed -i "s/__PORT__/${LISTEN_PORT}/g" /etc/nginx/sites-available/default

# 6. Clear Laravel caches
cd "${BACKEND_DIR}"

php artisan config:clear >/dev/null 2>&1 || true
php artisan route:clear >/dev/null 2>&1 || true
php artisan view:clear >/dev/null 2>&1 || true

# 7. Run migrations if enabled
if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
    php artisan migrate --force
fi

echo "[VisionFit] Starting AI Worker (:8001) + PHP-FPM + Nginx (:${LISTEN_PORT})..."

exec /usr/bin/supervisord -c /etc/supervisor/conf.d/visionfit.conf
