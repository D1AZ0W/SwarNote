#!/bin/sh
set -eu

python manage.py migrate --noinput
python manage.py seed_demo

exec gunicorn swarnote.wsgi:application \
  --bind "0.0.0.0:${PORT:-8080}" \
  --workers 1 \
  --threads 4 \
  --timeout 60
