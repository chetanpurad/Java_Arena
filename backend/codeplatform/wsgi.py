import os
from django.core.wsgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'codeplatform.settings')

application = get_wsgi_application()


def _warm_up_runner():
    # Start the always-running Java compiler now, so the first student does not wait for it.
    from django.conf import settings
    if settings.RUNNER_MODE == 'local':
        import threading
        from submissions import local_runner
        threading.Thread(target=local_runner.warm_up, name='runner-warm-up', daemon=True).start()


_warm_up_runner()
