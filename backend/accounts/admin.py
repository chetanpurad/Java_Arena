from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User, Department, AuditLog


@admin.register(User)
class JavaArenaUserAdmin(UserAdmin):
    list_display = ('email', 'full_name', 'role', 'is_active', 'roll_number', 'semester', 'section')
    list_filter = ('role', 'is_active', 'semester', 'section')
    search_fields = ('email', 'full_name', 'roll_number')
    fieldsets = UserAdmin.fieldsets + (
        ('JavaArena', {'fields': ('role', 'full_name', 'dept', 'roll_number', 'semester', 'section', 'designation')}),
    )


admin.site.register(Department)


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ('created_at', 'actor', 'action', 'summary')
    readonly_fields = [f.name for f in AuditLog._meta.fields]
