from django.contrib import admin, messages
from django.shortcuts import redirect
from django.urls import reverse

from .models import DigestSchedule, Dispatch, Newsletter, NewsletterSettings, Subscription


class SingletonAdmin(admin.ModelAdmin):
    """One settings row: the list page goes straight to it."""

    def has_add_permission(self, request) -> bool:
        return not self.model.objects.exists()

    def has_delete_permission(self, request, obj=None) -> bool:
        return False

    def changelist_view(self, request, extra_context=None):
        obj = self.model.load()
        opts = self.model._meta
        return redirect(reverse(f"admin:{opts.app_label}_{opts.model_name}_change", args=[obj.pk]))


@admin.register(DigestSchedule)
class DigestScheduleAdmin(SingletonAdmin):
    fields = ("is_active", "send_time", "weekdays", "last_sent_at")
    readonly_fields = ("last_sent_at",)


@admin.register(NewsletterSettings)
class NewsletterSettingsAdmin(SingletonAdmin):
    fields = ("is_active", "diseases", "frequency", "weekday", "day_of_month", "send_time",
              "auto_send", "last_run_at")
    readonly_fields = ("last_run_at",)


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = ("user", "digest_enabled", "newsletter_enabled", "updated_at")
    list_filter = ("digest_enabled", "newsletter_enabled")
    search_fields = ("user__email", "user__username")
    readonly_fields = ("unsubscribe_token", "created_at", "updated_at")


@admin.register(Dispatch)
class DispatchAdmin(admin.ModelAdmin):
    list_display = ("created_at", "kind", "events", "recipients", "failures")
    list_filter = ("kind",)

    def has_add_permission(self, request) -> bool:
        return False

    def has_change_permission(self, request, obj=None) -> bool:
        return False


@admin.register(Newsletter)
class NewsletterAdmin(admin.ModelAdmin):
    list_display = ("title", "period_start", "period_end", "status", "sent_at", "recipients")
    list_filter = ("status",)
    readonly_fields = ("status", "created_by", "sent_by", "sent_at", "recipients",
                       "created_at", "updated_at")
    actions = ("send_now",)

    @admin.action(description="Send the selected draft newsletters now")
    def send_now(self, request, queryset):
        from .newsletter import send

        count = 0
        for newsletter in queryset.filter(status=Newsletter.Status.DRAFT):
            send(newsletter, request.user)
            count += 1
        self.message_user(request, f"{count} newsletters sent.", messages.SUCCESS)
