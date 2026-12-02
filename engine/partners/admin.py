from django.contrib import admin, messages

from config import mail

from .models import PartnerAccess


@admin.register(PartnerAccess)
class PartnerAccessAdmin(admin.ModelAdmin):
    list_display = ("organisation", "user", "status", "requested_at", "last_used_at")
    list_filter = ("status",)
    search_fields = ("organisation", "user__email", "purpose")
    readonly_fields = ("user", "key_prefix", "key_created_at", "last_used_at", "decided_by",
                       "decided_at", "requested_at")
    exclude = ("key_hash",)
    actions = ("approve", "reject", "revoke")

    def _decide(self, request, queryset, status: str, verb: str, body: str) -> None:
        for access in queryset:
            access.decide(status, request.user)
            mail.send(f"Your partner data access was {verb}", body, [access.user.email])
        self.message_user(request, f"{queryset.count()} {verb}.", messages.SUCCESS)

    @admin.action(description="Approve the selected requests")
    def approve(self, request, queryset):
        self._decide(request, queryset, PartnerAccess.Status.APPROVED, "approved",
                     "Your request for RZDO-EWS API and RSS access was approved. Sign in and "
                     "open Email alerts > Partner data access to create your key.")

    @admin.action(description="Reject the selected requests")
    def reject(self, request, queryset):
        self._decide(request, queryset, PartnerAccess.Status.REJECTED, "rejected",
                     "Your request for RZDO-EWS API and RSS access was not approved.")

    @admin.action(description="Revoke access (the key stops working)")
    def revoke(self, request, queryset):
        self._decide(request, queryset, PartnerAccess.Status.REVOKED, "revoked",
                     "Your RZDO-EWS API and RSS access was revoked.")
