from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import FacultyQuestionViewSet, FacultyMCQViewSet, StudentProblemListView, StudentProblemDetailView

router = DefaultRouter()
router.register('faculty/coding', FacultyQuestionViewSet, basename='faculty-coding')
router.register('faculty/mcq', FacultyMCQViewSet, basename='faculty-mcq')

urlpatterns = [
    path('problems/', StudentProblemListView.as_view()),
    path('problems/<int:pk>/', StudentProblemDetailView.as_view()),
] + router.urls
