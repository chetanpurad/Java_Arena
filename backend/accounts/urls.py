from django.urls import path
from . import views
from .loadtest import LoadTestView

urlpatterns = [
    path('csrf/', views.CsrfView.as_view()),
    path('login/', views.LoginView.as_view()),
    path('logout/', views.LogoutView.as_view()),
    path('faculty-gate/', views.FacultyGateView.as_view()),
    path('me/', views.MeView.as_view()),
    path('register/', views.StudentRegisterView.as_view()),
    path('departments/', views.DepartmentListView.as_view()),
    path('password/change/', views.ChangePasswordView.as_view()),
    path('password/forgot/', views.ForgotPasswordView.as_view()),
    path('password/reset/', views.ResetPasswordView.as_view()),
    path('invite/', views.InviteAcceptView.as_view()),

    # Admin: faculty team management (invitation only)
    path('team/invites/', views.TeamInvitesView.as_view()),
    path('team/invites/<int:pk>/', views.TeamInvitesView.as_view()),
    path('team/faculty/', views.TeamFacultyView.as_view()),
    path('team/faculty/<int:pk>/', views.TeamFacultyView.as_view()),

    # Faculty: student management
    path('students/', views.StudentListCreateView.as_view()),
    path('students/access/', views.StudentAccessView.as_view()),
    path('students/<int:pk>/', views.StudentDetailView.as_view()),
    path('audit/', views.AuditLogView.as_view()),
    path('loadtest/', LoadTestView.as_view()),
]
