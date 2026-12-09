from django.urls import path

from . import views

urlpatterns = [
    path('playground/', views.PlaygroundRunView.as_view()),
    path('run/', views.RunCodeView.as_view()),
    path('submit/', views.SubmitCodeView.as_view()),
    path('mine/', views.MySubmissionsView.as_view()),
    path('<int:pk>/', views.SubmissionDetailView.as_view()),
    path('faculty/', views.FacultySubmissionsView.as_view()),
    path('faculty/test-run/', views.FacultyTestRunView.as_view()),
    path('faculty/runner-health/', views.RunnerHealthView.as_view()),
    path('faculty/leaderboard/', views.LeaderboardView.as_view()),
]
