from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def copy_marks(apps, schema_editor):
    """Existing answers: the marks they already have are the automatic marks."""
    StudentAnswer = apps.get_model('exams', 'StudentAnswer')
    StudentAnswer.objects.update(auto_marks=models.F('awarded_marks'))


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('exams', '0004_exam_coding_pick_exam_mcq_pick'),
    ]

    operations = [
        migrations.AddField(model_name='studentanswer', name='auto_marks',
                            field=models.DecimalField(decimal_places=2, default=0, max_digits=6)),
        migrations.AddField(model_name='studentanswer', name='manual_marks',
                            field=models.DecimalField(blank=True, decimal_places=2, max_digits=6, null=True)),
        migrations.AddField(model_name='studentanswer', name='review_note',
                            field=models.CharField(blank=True, default='', max_length=300)),
        migrations.AddField(model_name='studentanswer', name='reviewed_at',
                            field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name='studentanswer', name='reviewed_by',
                            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                                                    related_name='+', to=settings.AUTH_USER_MODEL)),
        migrations.RunPython(copy_marks, migrations.RunPython.noop),
    ]
