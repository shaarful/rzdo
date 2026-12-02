from django.contrib import admin, messages
from django.utils import timezone

from .models import HelpArticle, NewsArticle, NewsRevision


class NewsRevisionInline(admin.TabularInline):
    model = NewsRevision
    extra = 0
    can_delete = False
    fields = ("version", "title", "status", "edited_by", "created_at")
    readonly_fields = fields
    show_change_link = True

    def has_add_permission(self, request, obj=None) -> bool:
        return False


@admin.register(NewsArticle)
class NewsArticleAdmin(admin.ModelAdmin):
    list_display = ("title", "kind", "status", "pinned", "published_at", "version")
    list_filter = ("kind", "status", "pinned")
    search_fields = ("title", "summary", "body")
    prepopulated_fields = {"slug": ("title",)}
    readonly_fields = ("version", "created_by", "created_at", "updated_at")
    fields = ("title", "slug", "kind", "status", "pinned", "published_at", "summary", "body",
              "image", "image_alt", "version", "created_by", "created_at", "updated_at")
    inlines = (NewsRevisionInline,)
    actions = ("publish", "archive")

    def save_model(self, request, obj, form, change):
        if not change:
            obj.created_by = request.user
        obj.save_version(request.user)

    @admin.action(description="Publish the selected articles")
    def publish(self, request, queryset):
        for article in queryset:
            article.status = NewsArticle.Status.PUBLISHED
            article.published_at = article.published_at or timezone.now()
            article.save_version(request.user)
        self.message_user(request, "Published.", messages.SUCCESS)

    @admin.action(description="Archive the selected articles")
    def archive(self, request, queryset):
        for article in queryset:
            article.status = NewsArticle.Status.ARCHIVED
            article.save_version(request.user)
        self.message_user(request, "Archived. They stay readable in the news archive.",
                          messages.SUCCESS)


@admin.register(NewsRevision)
class NewsRevisionAdmin(admin.ModelAdmin):
    list_display = ("article", "version", "title", "status", "edited_by", "created_at")
    list_filter = ("article",)
    readonly_fields = ("article", "version", "title", "summary", "body", "image", "status",
                       "edited_by", "created_at")
    actions = ("restore",)

    def has_add_permission(self, request) -> bool:
        return False

    def has_change_permission(self, request, obj=None) -> bool:
        return False

    @admin.action(description="Restore this version (saved as a new version)")
    def restore(self, request, queryset):
        for revision in queryset:
            article = revision.article
            article.title = revision.title
            article.summary = revision.summary
            article.body = revision.body
            article.image.name = revision.image
            article.save_version(request.user)
        self.message_user(request, "Restored.", messages.SUCCESS)


@admin.register(HelpArticle)
class HelpArticleAdmin(admin.ModelAdmin):
    list_display = ("title", "category", "audience", "order", "is_published", "updated_at")
    list_filter = ("category", "audience", "is_published")
    list_editable = ("order", "is_published")
    search_fields = ("title", "body")
    prepopulated_fields = {"slug": ("title",)}
