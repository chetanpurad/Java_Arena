#!/bin/sh
# Container start: apply database migrations, make sure an administrator and the starter
# question bank exist, then serve the site.
set -e
python manage.py migrate --noinput
python manage.py seed --production || echo "Seeding skipped."
# One worker: the free plan has little memory, and background evaluation threads live in it.
exec gunicorn codeplatform.wsgi:application --bind 0.0.0.0:${PORT:-10000} --workers 1 --threads 8 --timeout 300
