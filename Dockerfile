FROM php:8.2-fpm-bookworm

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    YOLO_CONFIG_DIR=/tmp/Ultralytics \
    MPLCONFIGDIR=/tmp/matplotlib \
    AI_POSE_HOST=127.0.0.1 \
    AI_POSE_PORT=8001 \
    AI_POSE_URL=http://127.0.0.1:8001 \
    AI_POSE_DIR=/app/modules/model_AI/build/visionfit-ai-pro \
    AI_POSE_PYTHON=/app/modules/model_AI/build/visionfit-ai-pro/.venv/bin/python

# 1. System dependencies: PHP build libs, Nginx, Supervisor, Python 3, OpenCV/MediaPipe/HUD runtime libs

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    unzip \
    curl \
    nginx \
    supervisor \
    libzip-dev \
    libpng-dev \
    libjpeg62-turbo-dev \
    libfreetype6-dev \
    libonig-dev \
    libxml2-dev \
    libsqlite3-dev \
    libcurl4-openssl-dev \
    python3 \
    python3-venv \
    python3-pip \
    ffmpeg \
    libavcodec-extra \
    libx264-164 \
    libgl1 \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender1 \
    fonts-dejavu-core \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j"$(nproc)" pdo_mysql pdo_sqlite mbstring exif pcntl bcmath gd zip \
    && rm -rf /var/lib/apt/lists/*

RUN ffmpeg -hide_banner -encoders 2>/dev/null | grep -E 'libx264'

# 2. PHP runtime tuning for video chunk uploads and AI analysis (matches PhanTichAiController 300s timeout)
RUN { \
    echo "upload_max_filesize = 128M"; \
    echo "post_max_size = 128M"; \
    echo "max_execution_time = 300"; \
    echo "memory_limit = 512M"; \
    } > /usr/local/etc/php/conf.d/visionfit.ini \
    && { \
    echo "[www]"; \
    echo "clear_env = no"; \
    echo "catch_workers_output = yes"; \
    echo "decorate_workers_output = no"; \
    } > /usr/local/etc/php-fpm.d/zz-visionfit.conf

# 3. Composer
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app

# 4. Python AI environment (install CPU-only PyTorch first to keep image size small)
COPY modules/model_AI/build/visionfit-ai-pro/requirements.txt /tmp/ai-requirements.txt
RUN python3 -m venv /app/modules/model_AI/build/visionfit-ai-pro/.venv \
    && /app/modules/model_AI/build/visionfit-ai-pro/.venv/bin/pip install --upgrade pip \
    && /app/modules/model_AI/build/visionfit-ai-pro/.venv/bin/pip install --index-url https://download.pytorch.org/whl/cpu "torch>=2.2,<3" "torchvision>=0.17,<1" \
    && /app/modules/model_AI/build/visionfit-ai-pro/.venv/bin/pip install -r /tmp/ai-requirements.txt \
    && rm -f /tmp/ai-requirements.txt

# 5. Backend (Laravel) dependencies & source
COPY modules/backend/visionfit/composer.json modules/backend/visionfit/composer.lock /app/modules/backend/visionfit/
RUN composer install \
    --working-dir=/app/modules/backend/visionfit \
    --no-dev \
    --no-scripts \
    --no-autoloader \
    --prefer-dist \
    --no-interaction

COPY modules/backend/visionfit /app/modules/backend/visionfit
RUN composer dump-autoload --working-dir=/app/modules/backend/visionfit --optimize --no-dev \
    && php /app/modules/backend/visionfit/artisan package:discover --ansi || true

# 6. VisionFit AI Pro source & trained models
COPY modules/model_AI/build/visionfit-ai-pro /app/modules/model_AI/build/visionfit-ai-pro

# 7. Nginx, Supervisor & startup script
COPY docker/nginx.conf /etc/nginx/sites-available/default
COPY docker/supervisord.conf /etc/supervisor/conf.d/visionfit.conf
COPY docker/start.sh /usr/local/bin/start.sh
RUN sed -i 's/\r$//' /usr/local/bin/start.sh /etc/nginx/sites-available/default /etc/supervisor/conf.d/visionfit.conf \
    && chmod +x /usr/local/bin/start.sh

EXPOSE 3000

CMD ["/bin/bash", "/usr/local/bin/start.sh"]
