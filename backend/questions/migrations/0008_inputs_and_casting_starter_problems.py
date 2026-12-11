from django.db import migrations


def add_problems(apps, schema_editor):
    """Renames "Reading Input" to "Reading User Inputs" and adds the input and type-casting challenges (once)."""
    User = apps.get_model('accounts', 'User')
    Topic = apps.get_model('learning', 'Topic')
    from questions import starter_inputs_casting as starter
    owner = User.objects.filter(role__in=['admin', 'faculty']).order_by('id').first()
    if owner is None:
        return      # brand-new database: the seed command creates everything
    starter.install(apps.get_model('questions', 'Question'), apps.get_model('questions', 'TestCase'), Topic, owner)


class Migration(migrations.Migration):

    dependencies = [
        ('questions', '0007_operators_starter_problems'),
    ]

    operations = [migrations.RunPython(add_problems, migrations.RunPython.noop)]
