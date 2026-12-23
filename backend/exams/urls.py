from django.urls import path

from . import views

urlpatterns = [
    # Faculty
    path('faculty/', views.FacultyExamsView.as_view()),
    path('faculty/<int:pk>/', views.FacultyExamDetailView.as_view()),
    path('faculty/<int:pk>/publish/', views.FacultyExamPublishView.as_view()),
    path('faculty/<int:pk>/preview/', views.FacultyExamPreviewView.as_view()),
    path('faculty/<int:pk>/results/', views.FacultyExamResultsView.as_view()),
    path('faculty/attempts/<int:pk>/', views.FacultyAttemptDetailView.as_view()),
    path('faculty/answers/<int:pk>/marks/', views.FacultyAnswerMarksView.as_view()),
    path('faculty/<int:pk>/retakes/', views.FacultyRetakeView.as_view()),
    path('faculty/retakes/<int:pk>/', views.FacultyRetakeView.as_view()),
    # Student
    path('', views.StudentExamsView.as_view()),
    path('<int:pk>/start/', views.StudentExamStartView.as_view()),
    path('attempts/<int:pk>/', views.StudentAttemptView.as_view()),
    path('attempts/<int:pk>/answers/<int:eq_id>/', views.StudentAnswerView.as_view()),
    path('attempts/<int:pk>/run/', views.StudentAttemptRunView.as_view()),
    path('attempts/<int:pk>/submit/', views.StudentAttemptSubmitView.as_view()),
    path('attempts/<int:pk>/event/', views.StudentAttemptEventView.as_view()),
    path('results/', views.StudentResultsView.as_view()),
    path('results/<int:pk>/', views.StudentResultDetailView.as_view()),
]
