import hmac
import logging

from django.conf import settings
from django.contrib.auth import get_user_model, login, logout, update_session_auth_hash
from django.core.mail import send_mail
from django.db.models import Q
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Department, FacultyInvite, PasswordResetToken, AuditLog, PortalSettings
from .permissions import IsAdmin, IsFaculty, IsFullFaculty
from .serializers import (
    UserSerializer, StudentWriteSerializer, DepartmentSerializer, InviteSerializer,
    AuditLogSerializer, check_password_strength, email_taken,
)
from .utils import audit, LoginThrottle, IPThrottle

User = get_user_model()
log = logging.getLogger('javaarena.auth')

INVALID_LOGIN = 'Incorrect sign-in details. Check them and try again.'


def _send(to, subject, body):
    """Email delivery. With the default console backend the message is printed to the server log."""
    try:
        send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [to], fail_silently=False)
    except Exception:  # never leak mail failures to the client
        log.exception('Could not send email to %s', to)


def gate_ok(key):
    return hmac.compare_digest(str(key or ''), settings.FACULTY_LOGIN_KEY)


def end_other_sessions(user, keep_key):
    from django.contrib.sessions.models import Session
    for session in Session.objects.filter(expire_date__gte=timezone.now()).exclude(session_key=keep_key):
        if session.get_decoded().get('_auth_user_id') == str(user.pk):
            session.delete()


@method_decorator(ensure_csrf_cookie, name='dispatch')
class CsrfView(APIView):
    """Issues the CSRF cookie the SPA echoes back in the X-CSRFToken header."""
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({'detail': 'ok'})


@method_decorator(csrf_protect, name='dispatch')
class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [LoginThrottle]

    def post(self, request):
        # Students sign in with their USN; faculty sign in with their email.
        portal = request.data.get('portal')
        email = str(request.data.get('usn') or request.data.get('email') or '').strip().lower()
        password = str(request.data.get('password', ''))
        if not email or not password or portal not in ('student', 'faculty'):
            raise ValidationError({'detail': 'USN and password are required.' if portal == 'student'
                                   else 'Email and password are required.'})

        if portal == 'faculty' and not gate_ok(request.data.get('gate')):
            # Faculty sign-in only works from the hidden faculty address.
            return Response({'detail': INVALID_LOGIN}, status=status.HTTP_401_UNAUTHORIZED)
        if portal == 'student':
            user = User.objects.filter(role='student', roll_number__iexact=email).first()
        else:
            user = User.objects.filter(Q(email__iexact=email) | Q(username__iexact=email)).exclude(role='student').first()
        if user is None:
            # Burn the same hashing time as a real check to avoid user enumeration by timing.
            User().set_password(password)
            return Response({'detail': INVALID_LOGIN}, status=status.HTTP_401_UNAUTHORIZED)
        if not user.check_password(password):
            return Response({'detail': INVALID_LOGIN}, status=status.HTTP_401_UNAUTHORIZED)
        if not user.is_active:
            return Response({'detail': 'This account has been deactivated. Contact your faculty.'},
                            status=status.HTTP_403_FORBIDDEN)
        is_faculty_account = user.role in ('faculty', 'admin')

        login(request, user)  # rotates the session key (prevents session fixation)
        if not is_faculty_account:
            # One active session per student: signing in elsewhere signs out every other
            # device, so an examination cannot be open on two machines at once.
            end_other_sessions(user, request.session.session_key)
        # Remember me: persistent cookie; otherwise the session ends with the browser.
        request.session.set_expiry(settings.SESSION_COOKIE_AGE if request.data.get('remember') else 0)
        if is_faculty_account:
            audit(request, 'auth.login', user, summary=f'{user.email} signed in')
        return Response(UserSerializer(user).data)


class FacultyGateView(APIView):
    """Tells the web app whether a hidden faculty address is the right one (rate limited)."""
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [IPThrottle]
    throttle_scope = 'sensitive'

    def get(self, request):
        if gate_ok(request.query_params.get('key')):
            return Response({'ok': True})
        return Response({'detail': 'Not found.'}, status=404)


class LogoutView(APIView):
    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    def get(self, request):
        User.objects.filter(pk=request.user.pk).update(last_seen_at=timezone.now())
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        user = request.user
        name = str(request.data.get('full_name', user.full_name)).strip()
        if len(name) < 2:
            raise ValidationError({'full_name': 'Enter your full name.'})
        user.full_name = name[:150]
        if user.is_faculty and 'designation' in request.data:
            user.designation = str(request.data['designation'])[:100]
        user.save()
        return Response(UserSerializer(user).data)


class ChangePasswordView(APIView):
    throttle_classes = [IPThrottle]
    throttle_scope = 'sensitive'

    def post(self, request):
        user = request.user
        if not user.check_password(str(request.data.get('current_password', ''))):
            raise ValidationError({'current_password': 'Current password is incorrect.'})
        try:
            new = check_password_strength(str(request.data.get('new_password', '')), user)
        except ValidationError as exc:
            raise ValidationError({'new_password': exc.detail})
        user.set_password(new)
        user.save()
        update_session_auth_hash(request, user)  # keep this session, invalidate all others
        return Response({'detail': 'Password updated.'})


@method_decorator(csrf_protect, name='dispatch')
class ForgotPasswordView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [IPThrottle]
    throttle_scope = 'password_reset'

    def post(self, request):
        email = str(request.data.get('email', '')).strip().lower()
        user = User.objects.filter(email__iexact=email, is_active=True).first() if email else None
        if user:
            raw = PasswordResetToken.issue(user)
            link = f'{settings.FRONTEND_URL}/reset-password?token={raw}'
            _send(user.email, 'Reset your JavaArena password',
                  f'Hi {user.full_name},\n\nUse this link to set a new password. It expires in 30 minutes '
                  f'and can be used once.\n\n{link}\n\nIf you did not request this, ignore this email.')
        # Identical response whether or not the account exists.
        return Response({'detail': 'If an account exists for that email, a reset link has been sent.'})


@method_decorator(csrf_protect, name='dispatch')
class ResetPasswordView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [IPThrottle]
    throttle_scope = 'password_reset'

    def post(self, request):
        token = PasswordResetToken.find_valid(str(request.data.get('token', '')))
        if not token:
            raise ValidationError({'detail': 'This reset link is invalid or has expired. Request a new one.'})
        try:
            password = check_password_strength(str(request.data.get('password', '')), token.user)
        except ValidationError as exc:
            raise ValidationError({'password': exc.detail})
        token.user.set_password(password)  # changing the hash invalidates every existing session
        token.user.save()
        token.used_at = timezone.now()
        token.save(update_fields=['used_at'])
        return Response({'detail': 'Password updated. You can now sign in.'})


@method_decorator(csrf_protect, name='dispatch')
class StudentRegisterView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [IPThrottle]
    throttle_scope = 'register'

    def post(self, request):
        data = {k: v for k, v in request.data.items() if k != 'is_active'}
        ser = StudentWriteSerializer(data=data)
        ser.is_valid(raise_exception=True)
        user = ser.save()
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


class DepartmentListView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response(DepartmentSerializer(Department.objects.all(), many=True).data)


# ---- Faculty invitations ------------------------------------------------------
@method_decorator(csrf_protect, name='dispatch')
class InviteAcceptView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [IPThrottle]
    throttle_scope = 'register'

    def get(self, request):
        invite = FacultyInvite.find_valid(request.query_params.get('token', ''))
        if not invite:
            return Response({'detail': 'This invitation is invalid or has expired.'}, status=404)
        return Response({'email': invite.email, 'full_name': invite.full_name})

    def post(self, request):
        invite = FacultyInvite.find_valid(str(request.data.get('token', '')))
        if not invite:
            raise ValidationError({'detail': 'This invitation is invalid or has expired.'})
        if email_taken(invite.email):
            raise ValidationError({'detail': 'An account with this email already exists.'})
        name = str(request.data.get('full_name') or invite.full_name).strip()
        if len(name) < 2:
            raise ValidationError({'full_name': 'Enter your full name.'})
        try:
            password = check_password_strength(str(request.data.get('password', '')))
        except ValidationError as exc:
            raise ValidationError({'password': exc.detail})
        user = User(role='faculty', is_approved=True, username=invite.email, email=invite.email,
                    full_name=name[:150], dept=invite.dept, exams_only=invite.exams_only,
                    designation=str(request.data.get('designation', ''))[:100])
        user.set_password(password)
        user.save()
        invite.used_at = timezone.now()
        invite.save(update_fields=['used_at'])
        # New faculty are told where the hidden faculty sign-in page is.
        return Response({'detail': 'Account created. You can now sign in.',
                         'login_path': f'/portal/{settings.FACULTY_LOGIN_KEY}'}, status=201)


class TeamInvitesView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response(InviteSerializer(FacultyInvite.objects.select_related('dept', 'invited_by'), many=True).data)

    def post(self, request):
        email = str(request.data.get('email', '')).strip().lower()
        if not email or '@' not in email:
            raise ValidationError({'email': 'Enter a valid email address.'})
        if email_taken(email):
            raise ValidationError({'email': 'An account with this email already exists.'})
        dept = Department.objects.filter(pk=request.data.get('department')).first()
        invite, raw = FacultyInvite.issue(email, request.user, str(request.data.get('full_name', ''))[:150], dept,
                                          exams_only=bool(request.data.get('exams_only')))
        link = f'{settings.FRONTEND_URL}/faculty/accept-invite?token={raw}'
        _send(email, 'You are invited to JavaArena as faculty',
              f'{request.user.full_name} invited you to join JavaArena as faculty.\n\n'
              f'Create your account (link valid for 7 days):\n{link}\n\n'
              f'After that, sign in at: {settings.FRONTEND_URL}/portal/{settings.FACULTY_LOGIN_KEY}')
        audit(request, 'faculty.invite', invite, summary=f'Invited {email}')
        data = InviteSerializer(invite).data
        data['invite_link'] = link  # shown once so the admin can share it directly
        return Response(data, status=201)

    def delete(self, request, pk):
        invite = get_object_or_404(FacultyInvite, pk=pk, used_at__isnull=True)
        audit(request, 'faculty.invite_revoke', invite, summary=f'Revoked invite for {invite.email}')
        invite.delete()
        return Response(status=204)


class TeamFacultyView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        qs = User.objects.filter(role__in=['faculty', 'admin']).select_related('dept').order_by('full_name')
        return Response(UserSerializer(qs, many=True).data)

    def patch(self, request, pk):
        user = get_object_or_404(User, pk=pk, role='faculty')
        if 'is_active' in request.data:
            user.is_active = bool(request.data['is_active'])
            audit(request, 'faculty.activate' if user.is_active else 'faculty.deactivate', user, summary=user.email)
        if 'exams_only' in request.data:
            user.exams_only = bool(request.data['exams_only'])
            audit(request, 'faculty.exams_only' if user.exams_only else 'faculty.allow_all', user, summary=user.email)
        user.save(update_fields=['is_active', 'exams_only'])
        return Response(UserSerializer(user).data)


# ---- Student management (faculty) ----------------------------------------------
class StudentListCreateView(APIView):
    def get_permissions(self):
        return [IsFaculty() if self.request.method == 'GET' else IsFullFaculty()]

    def get(self, request):
        qs = User.objects.filter(role='student').select_related('dept')
        p = request.query_params
        if p.get('search'):
            s = p['search'].strip()
            qs = qs.filter(Q(full_name__icontains=s) | Q(email__icontains=s) | Q(roll_number__icontains=s))
        if p.get('semester'):
            qs = qs.filter(semester=p['semester'])
        if p.get('section'):
            qs = qs.filter(section__iexact=p['section'])
        if p.get('department'):
            qs = qs.filter(dept_id=p['department'])
        if p.get('status') in ('active', 'inactive'):
            qs = qs.filter(is_active=p['status'] == 'active')
        qs = qs.order_by('roll_number', 'full_name')
        total = qs.count()
        try:
            page = max(1, int(p.get('page', 1)))
            size = min(100, max(1, int(p.get('page_size', 25))))
        except ValueError:
            page, size = 1, 25
        rows = qs[(page - 1) * size: page * size]
        return Response({'count': total, 'page': page, 'page_size': size,
                         'results': UserSerializer(rows, many=True).data})

    def post(self, request):
        ser = StudentWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        user = ser.save()
        audit(request, 'student.create', user, summary=f'Added student {user.email}')
        return Response(UserSerializer(user).data, status=201)


class StudentAccessView(APIView):
    """
    The administrator decides what students can use: everything, or only examinations.
    POST {exams_only, ids: [..]} for chosen students, or {exams_only, semester?, section?} for a group (neither = all).
    `new_students: true` also applies the choice to students who register later.
    """
    permission_classes = [IsAdmin]

    def _state(self):
        students = User.objects.filter(role='student')
        return {'students': students.count(), 'exams_only': students.filter(exams_only=True).count(),
                'new_students_exams_only': PortalSettings.get().new_students_exams_only}

    def get(self, request):
        return Response(self._state())

    def post(self, request):
        if not isinstance(request.data.get('exams_only'), bool):
            raise ValidationError({'exams_only': 'Choose "Exams only" or "Allow all".'})
        value = request.data['exams_only']
        qs = User.objects.filter(role='student')
        if 'ids' in request.data:
            ids = request.data['ids']
            if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
                raise ValidationError({'ids': 'Expected a list.'})
            qs = qs.filter(pk__in=ids)
        if request.data.get('semester'):
            if not str(request.data['semester']).isdigit():
                raise ValidationError({'semester': 'Choose a semester.'})
            qs = qs.filter(semester=int(request.data['semester']))
        if request.data.get('section'):
            qs = qs.filter(section__iexact=str(request.data['section']))
        changed = qs.exclude(exams_only=value).update(exams_only=value)
        if request.data.get('new_students'):
            PortalSettings.objects.update_or_create(pk=1, defaults={'new_students_exams_only': value})
        audit(request, 'student.exams_only' if value else 'student.allow_all', summary=f'{changed} students',
              semester=str(request.data.get('semester') or ''), section=str(request.data.get('section') or ''),
              new_students=bool(request.data.get('new_students')))
        return Response({'changed': changed, **self._state()})


class StudentDetailView(APIView):
    def get_permissions(self):
        return [IsFaculty() if self.request.method == 'GET' else IsFullFaculty()]

    def get(self, request, pk):
        return Response(UserSerializer(get_object_or_404(User, pk=pk, role='student')).data)

    def patch(self, request, pk):
        user = get_object_or_404(User, pk=pk, role='student')
        ser = StudentWriteSerializer(user, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        was_active = user.is_active
        user = ser.save()
        action = 'student.update'
        if was_active != user.is_active:
            action = 'student.activate' if user.is_active else 'student.deactivate'
        audit(request, action, user, summary=user.email, fields=sorted(k for k in request.data if k != 'password'))
        return Response(UserSerializer(user).data)


class AuditLogView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request):
        qs = AuditLog.objects.select_related('actor')
        if request.user.role != 'admin':
            qs = qs.filter(actor=request.user)
        return Response(AuditLogSerializer(qs[:200], many=True).data)
