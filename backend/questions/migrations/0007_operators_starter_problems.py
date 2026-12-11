from django.db import migrations


def add_operator_problems(apps, schema_editor):
    """Adds the Operators topic and its starter coding challenges to an existing installation (once)."""
    User = apps.get_model('accounts', 'User')
    owner = User.objects.filter(role__in=['admin', 'faculty']).order_by('id').first()
    if owner is None:
        return      # brand-new database: the seed command creates them together with the rest
    from questions import starter_operators
    starter_operators.install(apps.get_model('questions', 'Question'), apps.get_model('questions', 'TestCase'),
                              apps.get_model('learning', 'Topic'), owner)


class Migration(migrations.Migration):

    dependencies = [
        ('questions', '0006_mcqoption_mcqquestion_alter_question_options_and_more'),
        ('learning', '0001_initial'),
        ('accounts', '0004_carry_over_codearena_users'),
    ]

    operations = [migrations.RunPython(add_operator_problems, migrations.RunPython.noop)]
