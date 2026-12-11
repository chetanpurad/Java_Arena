from django.contrib import admin
from django.http import JsonResponse
from django.conf import settings
from django.http import FileResponse, Http404
from django.urls import path, include, re_path

from exams import analytics


def health(request):
    return JsonResponse({'ok': True, 'service': 'javaarena-api'})


def spa(request):
    """Serve the web app for every non-API path so browser routes like /student/exams work on refresh."""
    index = settings.FRONTEND_DIST / 'index.html'
    if not index.exists():
        raise Http404('The web app has not been built.')
    response = FileResponse(index.open('rb'), content_type='text/html')
    response['Cache-Control'] = 'no-cache'
    return response


urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/health/', health),
    path('api/auth/', include('accounts.urls')),
    path('api/learning/', include('learning.urls')),
    path('api/questions/', include('questions.urls')),
    path('api/submissions/', include('submissions.urls')),
    path('api/exams/', include('exams.urls')),
    path('api/analytics/faculty/dashboard/', analytics.FacultyDashboardView.as_view()),
    path('api/analytics/faculty/overview/', analytics.FacultyAnalyticsView.as_view()),
    path('api/analytics/faculty/topic-progress/', analytics.FacultyTopicProgressView.as_view()),
    path('api/analytics/faculty/topic-progress/students/', analytics.FacultyTopicStudentsView.as_view()),
    path('api/analytics/faculty/students/<int:pk>/', analytics.FacultyStudentPerformanceView.as_view()),
    path('api/analytics/student/dashboard/', analytics.StudentDashboardView.as_view()),
    path('api/analytics/student/performance/', analytics.StudentPerformanceView.as_view()),
    re_path(r'^(?!api/|admin/|static/).*$', spa),
]
