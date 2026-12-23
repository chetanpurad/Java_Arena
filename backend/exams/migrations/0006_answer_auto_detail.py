from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [('exams', '0005_answer_review')]

    operations = [
        migrations.AddField(model_name='studentanswer', name='auto_detail',
                            field=models.JSONField(blank=True, default=dict)),
    ]
