from django.db import migrations


def add_content(apps, schema_editor):
    """Adds the course syllabus: missing topics, coding and "Debug the code" challenges, and MCQs (once; nothing existing is changed)."""
    User = apps.get_model('accounts', 'User')
    owner = User.objects.filter(role__in=['admin', 'faculty']).order_by('id').first()
    if owner is None:
        return      # brand-new database: the seed command creates everything
    from questions import syllabus
    get = lambda name: apps.get_model('questions', name)   # noqa: E731
    syllabus.install(get('Question'), get('TestCase'), get('CodeTemplate'), get('MCQQuestion'), get('MCQOption'),
                     apps.get_model('learning', 'Topic'), owner)


class Migration(migrations.Migration):

    dependencies = [
        ('questions', '0010_question_kind_debug'),
        ('learning', '0002_remove_lesson_topic_remove_lessoncompletion_lesson_and_more'),
        ('accounts', '0001_initial'),
    ]

    operations = [migrations.RunPython(add_content, migrations.RunPython.noop)]
