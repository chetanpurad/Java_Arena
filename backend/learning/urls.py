from django.urls import path

from . import views

urlpatterns = [
    path('faculty/topics/', views.FacultyTopicsView.as_view()),
]
