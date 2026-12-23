from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def keep_existing_results_visible(apps, schema_editor):
    """Examinations that already have attempts were showing marks to students; keep it that way.
    Only examinations created from now on start with their results withheld."""
    Exam = apps.get_model('exams', 'Exam')
    Exam.objects.filter(attempts__isnull=False).update(results_released=True)


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('exams', '0006_answer_auto_detail'),
    ]

    operations = [
        migrations.AddField(model_name='exam', name='results_released', field=models.BooleanField(default=False)),
        migrations.CreateModel(
            name='ExamRetake',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('start_at', models.DateTimeField()),
                ('end_at', models.DateTimeField()),
                ('note', models.CharField(blank=True, default='', max_length=255)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('attempt', models.OneToOneField(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='retake', to='exams.examattempt')),
                ('exam', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='retakes', to='exams.exam')),
                ('granted_by', models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to=settings.AUTH_USER_MODEL)),
                ('student', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='exam_retakes', to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ['-created_at']},
        ),
        migrations.RunPython(keep_existing_results_visible, migrations.RunPython.noop),
    ]
