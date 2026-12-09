from django.contrib import admin

from .models import Question, TestCase, MCQQuestion, MCQOption


class TestCaseInline(admin.TabularInline):
    model = TestCase
    extra = 0


@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    list_display = ('title', 'difficulty', 'topic', 'is_active')
    inlines = [TestCaseInline]


class MCQOptionInline(admin.TabularInline):
    model = MCQOption
    extra = 0


@admin.register(MCQQuestion)
class MCQAdmin(admin.ModelAdmin):
    list_display = ('statement', 'difficulty', 'topic', 'is_active')
    inlines = [MCQOptionInline]
