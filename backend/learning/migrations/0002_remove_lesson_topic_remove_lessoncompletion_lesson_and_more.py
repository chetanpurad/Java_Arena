from django.db import migrations


class Migration(migrations.Migration):
    """Lessons, learning materials and learning progress were removed from the product. Topics stay."""

    dependencies = [
        ('learning', '0001_initial'),
    ]

    operations = [
        migrations.DeleteModel(name='LessonCompletion'),
        migrations.DeleteModel(name='StudentProgress'),
        migrations.DeleteModel(name='LearningMaterial'),
        migrations.DeleteModel(name='Lesson'),
    ]
