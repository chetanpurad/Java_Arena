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


# Legacy names kept so older imports keep working.
IsApprovedFaculty = IsFaculty
IsFacultyOrAdmin = IsFaculty


class IsStudent(BasePermission):
    def has_permission(self, request, view):
        return _ok(request.user) and request.user.role == 'student'
