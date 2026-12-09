import bleach
from rest_framework.throttling import SimpleRateThrottle

from .models import AuditLog


def client_ip(request):
    return request.META.get('REMOTE_ADDR')


def audit(request, action, target=None, summary='', **metadata):
    """Record an important faculty/admin action."""
    AuditLog.objects.create(
        actor=request.user if request.user.is_authenticated else None,
        action=action,
        target_type=target.__class__.__name__ if target is not None else '',
        target_id=str(getattr(target, 'pk', '') or ''),
        summary=(summary or str(target or ''))[:255],
        metadata=metadata,
        ip_address=client_ip(request),
    )


# ---- HTML sanitisation for faculty-authored rich text -----------------------
ALLOWED_TAGS = [
    'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre',
    'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'span', 'mark',
]
ALLOWED_ATTRS = {
    'a': ['href', 'title', 'target', 'rel'],
    'img': ['src', 'alt', 'title', 'width', 'height'],
    'code': ['class'],
    'pre': ['class', 'data-output'],
    'span': ['class'],
    'th': ['colspan', 'rowspan'],
    'td': ['colspan', 'rowspan'],
}


def clean_html(html):
    return bleach.clean(html or '', tags=ALLOWED_TAGS, attributes=ALLOWED_ATTRS,
                        protocols=['http', 'https', 'mailto'], strip=True)


# ---- Throttles ----------------------------------------------------------------
class LoginThrottle(SimpleRateThrottle):
    """Limits attempts per IP + email pair so one account can't be brute-forced."""
    scope = 'login'

    def get_cache_key(self, request, view):
        email = str(request.data.get('usn') or request.data.get('email') or '').strip().lower()[:254]
        return self.cache_format % {'scope': self.scope, 'ident': f'{self.get_ident(request)}:{email}'}


class IPThrottle(SimpleRateThrottle):
    """Per-IP throttle; the view sets `throttle_scope`."""

    def allow_request(self, request, view):
        self.scope = getattr(view, 'throttle_scope', 'sensitive')
        self.rate = self.get_rate()
        self.num_requests, self.duration = self.parse_rate(self.rate)
        return super().allow_request(request, view)

    def __init__(self):
        pass

    def get_cache_key(self, request, view):
        ident = request.user.pk if request.user.is_authenticated else self.get_ident(request)
        return self.cache_format % {'scope': self.scope, 'ident': ident}
