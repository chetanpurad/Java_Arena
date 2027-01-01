from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import Department, FacultyInvite, AuditLog, PortalSettings

User = get_user_model()


def check_password_strength(password, user=None):
    try:
        validate_password(password, user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(list(exc.messages))
    return password


def email_taken(email, exclude_pk=None):
    qs = User.objects.filter(email__iexact=email.strip())
    if exclude_pk:
        qs = qs.exclude(pk=exclude_pk)
    return qs.exists()


class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = ['id', 'name', 'code']


class UserSerializer(serializers.ModelSerializer):
    """Safe public representation. Never includes the password hash."""
    department = DepartmentSerializer(source='dept', read_only=True)
    usn = serializers.CharField(source='roll_number', read_only=True)

    class Meta:
        model = User
        fields = ['id', 'email', 'full_name', 'role', 'is_active', 'department', 'usn',
                  'semester', 'section', 'designation', 'exams_only', 'created_at', 'last_login', 'last_seen_at']
        read_only_fields = fields


class StudentWriteSerializer(serializers.ModelSerializer):
    """Used for self-registration and for faculty adding / editing students."""
    usn = serializers.CharField(source='roll_number', max_length=50)
    # Optional: students belong to BCA unless faculty choose another department.
    department = serializers.PrimaryKeyRelatedField(source='dept', queryset=Department.objects.all(), required=False)
    password = serializers.CharField(write_only=True, required=False, trim_whitespace=False)
    semester = serializers.IntegerField(min_value=1, max_value=6)
    section = serializers.RegexField(r'^[A-Za-z]{1,2}$', max_length=2)
    full_name = serializers.CharField(max_length=150, min_length=2)
    email = serializers.EmailField()

    class Meta:
        model = User
        fields = ['full_name', 'usn', 'email', 'department', 'semester', 'section', 'password', 'is_active']
        extra_kwargs = {'is_active': {'required': False}}

    def validate_email(self, value):
        if email_taken(value, self.instance.pk if self.instance else None):
            raise serializers.ValidationError('An account with this email already exists.')
        return value.lower()

    def validate_usn(self, value):
        value = value.strip().upper()
        qs = User.objects.filter(roll_number__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('A student with this USN already exists.')
        return value

    def validate_section(self, value):
        return value.upper()

    def validate(self, attrs):
        # College rule: the email is the student's USN at the college domain.
        domain = settings.STUDENT_EMAIL_DOMAIN
        if domain and ('email' in attrs or 'roll_number' in attrs):
            usn = attrs.get('roll_number', getattr(self.instance, 'roll_number', '') or '')
            email = attrs.get('email', getattr(self.instance, 'email', '') or '')
            expected = f'{usn.lower()}@{domain}'
            if email.lower() != expected:
                raise serializers.ValidationError({'email': f'Email must be your USN followed by @{domain} ({expected}).'})
        if not self.instance and not attrs.get('password'):
            raise serializers.ValidationError({'password': 'Password is required.'})
        if attrs.get('password'):
            check_password_strength(attrs['password'])
        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        if not validated_data.get('dept'):
            validated_data['dept'], _ = Department.objects.get_or_create(code='BCA', defaults={'name': 'Computer Applications'})
        user = User(role='student', is_approved=True, exams_only=PortalSettings.get().new_students_exams_only, username=validated_data['email'], **validated_data)
        user.set_password(password)
        user.save()
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        for k, v in validated_data.items():
            setattr(instance, k, v)
        if 'email' in validated_data:
            instance.username = validated_data['email']
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class InviteSerializer(serializers.ModelSerializer):
    department = DepartmentSerializer(source='dept', read_only=True)
    invited_by = serializers.CharField(source='invited_by.full_name', read_only=True, default='')
    status = serializers.SerializerMethodField()

    class Meta:
        model = FacultyInvite
        fields = ['id', 'email', 'full_name', 'department', 'exams_only', 'invited_by', 'created_at', 'expires_at', 'status']

    def get_status(self, obj):
        if obj.used_at:
            return 'accepted'
        return 'pending' if obj.is_valid else 'expired'


class AuditLogSerializer(serializers.ModelSerializer):
    actor = serializers.CharField(source='actor.full_name', read_only=True, default='System')

    class Meta:
        model = AuditLog
        fields = ['id', 'actor', 'action', 'target_type', 'target_id', 'summary', 'ip_address', 'created_at']
