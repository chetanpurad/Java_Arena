from rest_framework.permissions import BasePermission


def _ok(user):
    return bool(user and user.is_authenticated and user.is_active)


class IsAdmin(BasePermission):
    def has_permission(self, request, view):
        return _ok(request.user) and request.user.role == 'admin'


class IsFaculty(BasePermission):
    """Faculty portal access. Admins are faculty with extra team-management rights."""

    def has_permission(self, request, view):
        u = request.user
        return _ok(u) and u.role in ('faculty', 'admin') and u.is_approved


class IsFullFaculty(IsFaculty):
    """Faculty the administrator allows everything, not only examinations."""
    message = 'Your administrator has given you access to examinations only.'

    def has_permission(self, request, view):
        return super().has_permission(request, view) and not request.user.exams_only


# Legacy names kept so older imports keep working.
IsApprovedFaculty = IsFaculty
IsFacultyOrAdmin = IsFaculty


class IsStudent(BasePermission):
    def has_permission(self, request, view):
        return _ok(request.user) and request.user.role == 'student'


class CanPractise(IsStudent):
    """Students who may use coding practice as well as examinations."""
    message = 'Your administrator has given you access to examinations only.'

    def has_permission(self, request, view):
        return super().has_permission(request, view) and not request.user.exams_only


class NotExamsOnly(BasePermission):
    """Anybody signed in who is not limited to examinations."""
    message = 'Your administrator has given you access to examinations only.'

    def has_permission(self, request, view):
        return _ok(request.user) and not request.user.exams_only
