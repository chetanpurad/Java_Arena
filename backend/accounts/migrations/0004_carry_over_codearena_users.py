import re

from django.db import migrations


def carry_over(apps, schema_editor):
    """Map legacy CodeArena user data onto the JavaArena schema."""
    User = apps.get_model('accounts', 'User')
    Department = apps.get_model('accounts', 'Department')
    for user in User.objects.all():
        changed = []
        legacy = (user.department or '').strip()
        if legacy:
            code = (re.sub(r'[^A-Za-z0-9]', '', legacy)[:20] or 'DEPT').upper()
            dept = Department.objects.filter(name__iexact=legacy).first()
            if dept is None:
                base, n = code, 1
                while Department.objects.filter(code=code).exists():
                    n += 1
                    code = f'{base[:17]}{n}'
                dept = Department.objects.create(name=legacy[:120], code=code)
            user.dept = dept
            changed.append('dept')
        if not user.full_name:
            user.full_name = f'{user.first_name} {user.last_name}'.strip() or user.username
            changed.append('full_name')
        if changed:
            user.save(update_fields=changed)


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0003_auditlog_department_facultyinvite_passwordresettoken_and_more'),
    ]

    operations = [
        migrations.RunPython(carry_over, migrations.RunPython.noop),
        migrations.RemoveField(model_name='user', name='department'),
    ]
