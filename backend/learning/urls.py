from django.urls import path

from . import views

urlpatterns = [
    # Faculty
    path('faculty/topics/', views.FacultyTopicsView.as_view()),
    path('faculty/topics/reorder/', views.ReorderView.as_view()),
    path('faculty/topics/<int:pk>/', views.FacultyTopicDetailView.as_view()),
    path('faculty/topics/<int:topic_id>/lessons/', views.FacultyLessonsView.as_view()),
    path('faculty/topics/<int:topic_id>/materials/', views.FacultyMaterialsView.as_view()),
    path('faculty/materials/', views.FacultyAllMaterialsView.as_view()),
    path('faculty/lessons/reorder/', views.LessonReorderView.as_view()),
    path('faculty/lessons/<int:pk>/', views.FacultyLessonDetailView.as_view()),
    path('faculty/materials/<int:pk>/', views.FacultyMaterialDetailView.as_view()),
    path('faculty/uploads/', views.EditorImageUploadView.as_view()),
    # Shared (authorised per role inside the view)
    path('files/<int:pk>/', views.FileView.as_view()),
    # Student
    path('syllabus/', views.SyllabusView.as_view()),
    path('topics/<int:pk>/', views.StudentTopicView.as_view()),
    path('topics/<int:pk>/progress/', views.TopicProgressView.as_view()),
    path('lessons/<int:pk>/progress/', views.LessonProgressView.as_view()),
]
