"""
Django settings for JavaArena (evolved from the CodeArena `codeplatform` project).
All secrets and environment-specific values come from environment variables / backend/.env.
"""
from pathlib import Path

import dj_database_url
from decouple import config

BASE_DIR = Path(__file__).resolve().parent.parent


def _csv(value):
    return [v.strip() for v in value.split(',') if v.strip()]


# ---- Security ------------------------------------------------------------------
DEBUG = config('DEBUG', default=False, cast=bool)
SECRET_KEY = config('SECRET_KEY', default='dev-only-insecure-key-change-me' if DEBUG else '')
if not SECRET_KEY:
    raise RuntimeError('SECRET_KEY must be set when DEBUG is False.')

ALLOWED_HOSTS = config('ALLOWED_HOSTS', default='localhost,127.0.0.1', cast=_csv)
CSRF_TRUSTED_ORIGINS = config('CSRF_TRUSTED_ORIGINS', default='http://localhost:5173,http://127.0.0.1:5173', cast=_csv)
FRONTEND_URL = config('FRONTEND_URL', default='http://localhost:5173').rstrip('/')
# On Render the public hostname is provided automatically.
RENDER_HOST = config('RENDER_EXTERNAL_HOSTNAME', default='')
if RENDER_HOST:
    ALLOWED_HOSTS.append(RENDER_HOST)
    CSRF_TRUSTED_ORIGINS.append(f'https://{RENDER_HOST}')
    FRONTEND_URL = config('FRONTEND_URL', default=f'https://{RENDER_HOST}').rstrip('/')
# On Google Cloud Run (which sets K_SERVICE) the public address ends in .run.app.
if config('K_SERVICE', default=''):
    ALLOWED_HOSTS.append('.run.app')
    CSRF_TRUSTED_ORIGINS.append('https://*.run.app')

SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Lax'
SESSION_COOKIE_SECURE = not DEBUG
SESSION_COOKIE_AGE = 60 * 60 * 24 * 14          # "remember me" lifetime
SESSION_COOKIE_NAME = 'javaarena_session'
CSRF_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SAMESITE = 'Lax'
CSRF_COOKIE_HTTPONLY = False                    # the SPA reads it to send X-CSRFToken
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = 'same-origin'
X_FRAME_OPTIONS = 'DENY'
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = config('SECURE_SSL_REDIRECT', default=True, cast=bool)
    SECURE_REDIRECT_EXEMPT = [r'^api/health/$']      # platform health checks use plain HTTP
    SECURE_HSTS_SECONDS = 60 * 60 * 24 * 30

# ---- Applications ----------------------------------------------------------------
INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'corsheaders',
    'rest_framework',
    'accounts',
    'learning',
    'questions',
    'submissions',
    'exams',
]

AUTH_USER_MODEL = 'accounts.User'
# Shown in the heading of exported result sheets.
COLLEGE_NAME = config('COLLEGE_NAME', default='KLE Technological University')
DEPARTMENT_NAME = config('DEPARTMENT_NAME', default='Department of Computer Applications (BCA)')
# Faculty sign in at a hidden address: /portal/<FACULTY_LOGIN_KEY>. The server also refuses
# faculty sign-in without this key. Change it by setting FACULTY_LOGIN_KEY.
FACULTY_LOGIN_KEY = config('FACULTY_LOGIN_KEY', default='kletech-staff').strip()
# A student's email must be <usn>@<this domain>. Leave empty to accept any email.
STUDENT_EMAIL_DOMAIN = config('STUDENT_EMAIL_DOMAIN', default='kletech.ac.in').strip().lower()

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'codeplatform.urls'

TEMPLATES = [{
    'BACKEND': 'django.template.backends.django.DjangoTemplates',
    'DIRS': [],
    'APP_DIRS': True,
    'OPTIONS': {'context_processors': [
        'django.template.context_processors.debug',
        'django.template.context_processors.request',
        'django.contrib.auth.context_processors.auth',
        'django.contrib.messages.context_processors.messages',
    ]},
}]

WSGI_APPLICATION = 'codeplatform.wsgi.application'

# ---- Database --------------------------------------------------------------------
# PostgreSQL in every real environment (DATABASE_URL=postgres://...). With no
# DATABASE_URL set, a local SQLite file is used so the project runs with zero setup.
DATABASES = {
    'default': dj_database_url.parse(
        config('DATABASE_URL', default=f"sqlite:///{(BASE_DIR / 'db.sqlite3').as_posix()}"),
        conn_max_age=600,
        # Neon closes connections when nobody has used the website for a few minutes. Without this check the
        # next request on such a connection fails with an error page.
        conn_health_checks=True,
        ssl_require=config('DATABASE_SSL', default=False, cast=bool),
    )
}

# Pooled connection strings (for example Neon's "-pooler" host) go through PgBouncer,
# which does not support server-side cursors.
if '-pooler' in str(DATABASES['default'].get('HOST', '')):
    DATABASES['default']['DISABLE_SERVER_SIDE_CURSORS'] = True

# ---- Passwords -------------------------------------------------------------------
PASSWORD_HASHERS = [
    'accounts.hashers.LeanArgon2PasswordHasher',             # Argon2id, sized for small hosts (see accounts/hashers.py)
    'django.contrib.auth.hashers.PBKDF2PasswordHasher',      # verifies legacy CodeArena hashes; upgraded on login
]
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator', 'OPTIONS': {'min_length': 8}},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

# ---- I18N ------------------------------------------------------------------------
LANGUAGE_CODE = 'en-us'
TIME_ZONE = config('TIME_ZONE', default='Asia/Kolkata')
USE_I18N = True
USE_TZ = True

# ---- Static & uploads --------------------------------------------------------------
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STORAGES = {
    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
    'staticfiles': {'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage' if not DEBUG
                    else 'django.contrib.staticfiles.storage.StaticFilesStorage'},
}
# Built web app (frontend/dist). When present, Django serves the site itself, so the whole
# platform is one service on one URL (used for hosting; in development Vite serves it).
FRONTEND_DIST = Path(config('FRONTEND_DIST', default=str(BASE_DIR.parent / 'frontend' / 'dist')))
if (FRONTEND_DIST / 'index.html').exists():
    WHITENOISE_ROOT = FRONTEND_DIST
    # Built files carry a fingerprint in their name, so browsers may keep them for good. This matters most for
    # the 7 MB Java compiler behind "Run Code": each student downloads it once, not before every examination.
    WHITENOISE_IMMUTABLE_FILE_TEST = r'^/assets/.+-[\w-]{8}\.\w+$'
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# ---- REST framework ----------------------------------------------------------------
REST_FRAMEWORK = {
    # Cookie sessions; DRF's SessionAuthentication enforces CSRF on unsafe methods.
    'DEFAULT_AUTHENTICATION_CLASSES': ('rest_framework.authentication.SessionAuthentication',),
    'DEFAULT_PERMISSION_CLASSES': ('rest_framework.permissions.IsAuthenticated',),
    'DEFAULT_RENDERER_CLASSES': ('rest_framework.renderers.JSONRenderer',),
    'DEFAULT_THROTTLE_RATES': {
        'login': config('THROTTLE_LOGIN', default='8/min'),
        'password_reset': '5/hour',
        'register': config('THROTTLE_REGISTER', default='400/hour'),      # a whole college can share one internet address
        'sensitive': '10/min',
        'run': config('THROTTLE_RUN', default='30/min'),
        'submit': config('THROTTLE_SUBMIT', default='12/min'),
    },
}

# ---- CORS (only needed when the SPA is served from a different origin) --------------
CORS_ALLOWED_ORIGINS = config('CORS_ORIGINS', default='', cast=_csv)
CORS_ALLOW_CREDENTIALS = True

# ---- Email ---------------------------------------------------------------------------
EMAIL_BACKEND = config('EMAIL_BACKEND', default='django.core.mail.backends.console.EmailBackend')
EMAIL_HOST = config('EMAIL_HOST', default='')
EMAIL_PORT = config('EMAIL_PORT', default=587, cast=int)
EMAIL_HOST_USER = config('EMAIL_HOST_USER', default='')
EMAIL_HOST_PASSWORD = config('EMAIL_HOST_PASSWORD', default='')
EMAIL_USE_TLS = config('EMAIL_USE_TLS', default=True, cast=bool)
EMAIL_TIMEOUT = 10      # a mail server that does not answer must not keep the page waiting
DEFAULT_FROM_EMAIL = config('DEFAULT_FROM_EMAIL', default='JavaArena <no-reply@javaarena.local>')

# ---- Code execution service ------------------------------------------------------------
# Untrusted code is never run in this process. It is sent to the isolated runner service.
# RUNNER_MODE=docker: isolated runner service with Docker sandboxes (strongest isolation).
# RUNNER_MODE=local : built-in runner for hosts that cannot start containers (e.g. Render).
RUNNER_MODE = config('RUNNER_MODE', default='docker')
RUNNER_URL = config('RUNNER_URL', default='http://127.0.0.1:8090').rstrip('/')
RUNNER_SECRET = config('RUNNER_SECRET', default='dev-runner-secret' if DEBUG else '')
ENABLED_LANGUAGES = ['java']
MAX_SOURCE_BYTES = 64 * 1024
# Judge examination code in the background while students are still writing (see exams/precheck.py).
PRECHECK_EXAM_CODE = config('PRECHECK_EXAM_CODE', default=True, cast=bool)

# ---- Logging -----------------------------------------------------------------------------
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {'std': {'format': '%(asctime)s %(levelname)s %(name)s: %(message)s'}},
    'handlers': {'console': {'class': 'logging.StreamHandler', 'formatter': 'std'}},
    'root': {'handlers': ['console'], 'level': 'INFO'},
    'loggers': {'django.request': {'level': 'ERROR'}, 'javaarena': {'level': 'INFO'}},
}
