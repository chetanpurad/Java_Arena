#!/bin/sh
# Container start: apply database migrations, make sure an administrator and the starter
# question bank exist, then serve the site.
set -e
python manage.py migrate --noinput
python manage.py seed --production || echo "Seeding skipped."
# One worker: the free plan has little memory, and background evaluation threads live in it.
# Threads are cheap; enough of them keeps the site responsive while some requests wait for the code runner.
exec gunicorn codeplatform.wsgi:application --bind 0.0.0.0:${PORT:-10000} --workers 1 --threads ${WEB_THREADS:-48} --timeout 300
