"""Content management (SRS §3.7): news and status updates, FAQ and help centre.

Edited by administrators in Django admin; no code deployment is needed to change it.
Text is Markdown, shown as sanitised HTML.
"""
from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils import timezone

from config.rich_text import render_markdown


class NewsArticle(models.Model):
    """Platform news or a system status update, shown on the dashboard landing page."""

    class Kind(models.TextChoices):
        NEWS = "news", "News"
        STATUS = "status", "System status"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    title = models.CharField(max_length=255)
    slug = models.SlugField(max_length=255, unique=True)
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.NEWS)
    summary = models.CharField(max_length=500, blank=True,
                               help_text="One or two sentences for the landing page.")
    body = models.TextField(help_text="Markdown: **bold**, *italic*, [links](https://…), "
                                      "lists, and images uploaded below.")
    image = models.ImageField(upload_to="news/%Y/%m/", blank=True,
                              help_text="Shown at the top of the article.")
    image_alt = models.CharField(max_length=255, blank=True, help_text="Describe the image.")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT,
                              db_index=True)
    pinned = models.BooleanField(default=False,
                                 help_text="Keep at the top of the landing page.")
    published_at = models.DateTimeField(null=True, blank=True, db_index=True)
    version = models.PositiveIntegerField(default=0, editable=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-pinned", "-published_at"]
        verbose_name = "news article"

    def __str__(self) -> str:
        return self.title

    @property
    def body_html(self) -> str:
        return render_markdown(self.body)

    def save_version(self, user=None) -> NewsRevision:
        """Save the article and keep a copy of this version (versioning, §3.7)."""
        if self.status == self.Status.PUBLISHED and self.published_at is None:
            self.published_at = timezone.now()
        self.version += 1
        self.save()
        return NewsRevision.objects.create(
            article=self, version=self.version, title=self.title, summary=self.summary,
            body=self.body, image=self.image.name if self.image else "",
            status=self.status,
            edited_by=user if user is not None and user.is_authenticated else None,
        )


class NewsRevision(models.Model):
    """A saved version of a news article. Any version can be restored."""

    article = models.ForeignKey(NewsArticle, on_delete=models.CASCADE, related_name="revisions")
    version = models.PositiveIntegerField()
    title = models.CharField(max_length=255)
    summary = models.CharField(max_length=500, blank=True)
    body = models.TextField()
    image = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=10)
    edited_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                  on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-version"]
        constraints = [
            models.UniqueConstraint(fields=["article", "version"], name="unique_news_version"),
        ]

    def __str__(self) -> str:
        return f"{self.article} v{self.version}"


class HelpArticle(models.Model):
    """An FAQ answer, a guide or a tutorial in the in-app help centre."""

    class Category(models.TextChoices):
        FAQ = "faq", "Frequently asked question"
        GUIDE = "guide", "User guide"
        TUTORIAL = "tutorial", "Tutorial"

    class Audience(models.TextChoices):
        EVERYONE = "everyone", "Everyone"
        MODERATOR = "moderator", "Moderators and administrators"
        ADMIN = "admin", "Administrators"

    title = models.CharField(max_length=255, help_text="For an FAQ, the question.")
    slug = models.SlugField(max_length=255, unique=True)
    category = models.CharField(max_length=10, choices=Category.choices, default=Category.FAQ,
                                db_index=True)
    audience = models.CharField(max_length=10, choices=Audience.choices,
                                default=Audience.EVERYONE)
    body = models.TextField(help_text="Markdown.")
    video_url = models.URLField(blank=True,
                                help_text="A tutorial video (YouTube, Vimeo or an .mp4 link).")
    pages = models.JSONField(
        default=list, blank=True,
        help_text='Console pages where the help widget suggests this article, e.g. '
                  '["/", "/moderation"]. A path also matches the pages below it.',
    )
    order = models.PositiveSmallIntegerField(default=100)
    is_published = models.BooleanField(default=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["category", "order", "title"]

    def __str__(self) -> str:
        return self.title

    @property
    def body_html(self) -> str:
        return render_markdown(self.body)
