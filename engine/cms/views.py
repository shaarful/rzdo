"""News and help centre API (SRS §3.7). Public; help articles follow the reader's role."""
from __future__ import annotations

from django.db.models import Q
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers
from rest_framework.permissions import AllowAny

from accounts.roles import ADMIN, MODERATOR, has_role

from .models import HelpArticle, NewsArticle


class NewsListSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = NewsArticle
        fields = ("id", "slug", "title", "kind", "summary", "status", "pinned", "published_at",
                  "image_url", "image_alt", "version")
        read_only_fields = fields

    def get_image_url(self, article: NewsArticle) -> str | None:
        return article.image.url if article.image else None


class NewsSerializer(NewsListSerializer):
    body_html = serializers.CharField(read_only=True)

    class Meta(NewsListSerializer.Meta):
        fields = (*NewsListSerializer.Meta.fields, "body_html", "updated_at")
        read_only_fields = fields


class HelpListSerializer(serializers.ModelSerializer):
    class Meta:
        model = HelpArticle
        fields = ("id", "slug", "title", "category", "audience", "pages", "video_url")
        read_only_fields = fields

    pages = serializers.ListField(child=serializers.CharField(), read_only=True)


class HelpSerializer(HelpListSerializer):
    body_html = serializers.CharField(read_only=True)

    class Meta(HelpListSerializer.Meta):
        fields = (*HelpListSerializer.Meta.fields, "body_html", "updated_at")
        read_only_fields = fields


class NewsListView(generics.ListAPIView):
    """Published news; ?archived=1 for the archive, ?kind=status for status updates."""

    permission_classes = [AllowAny]
    serializer_class = NewsListSerializer

    def get_queryset(self):
        params = self.request.query_params
        status = (NewsArticle.Status.ARCHIVED if params.get("archived") == "1"
                  else NewsArticle.Status.PUBLISHED)
        news = NewsArticle.objects.filter(status=status)
        if params.get("kind"):
            news = news.filter(kind=params["kind"])
        return news

    @extend_schema(parameters=[OpenApiParameter("archived", str, enum=["1"]),
                               OpenApiParameter("kind", str, enum=["news", "status"])])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class NewsDetailView(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = NewsSerializer
    lookup_field = "slug"

    def get_queryset(self):
        return NewsArticle.objects.filter(
            status__in=[NewsArticle.Status.PUBLISHED, NewsArticle.Status.ARCHIVED],
        )


def _audiences(user) -> list[str]:
    audiences = [HelpArticle.Audience.EVERYONE]
    if has_role(user, MODERATOR):
        audiences.append(HelpArticle.Audience.MODERATOR)
    if has_role(user, ADMIN):
        audiences.append(HelpArticle.Audience.ADMIN)
    return audiences


def _help(request):
    return HelpArticle.objects.filter(is_published=True, audience__in=_audiences(request.user))


def matches_page(pages: list[str], path: str) -> bool:
    """True when the article is meant for this console page (or a page above it)."""
    path = "/" + path.strip("/")
    for page in pages:
        page = "/" + str(page).strip("/")
        if page == "/" and path == "/":
            return True
        if page != "/" and (path == page or path.startswith(page + "/")):
            return True
    return False


class HelpListView(generics.ListAPIView):
    """The help centre: search with ?q=, filter by ?category=, or ?page=/moderation for the
    contextual help widget."""

    permission_classes = [AllowAny]
    serializer_class = HelpListSerializer
    pagination_class = None

    def get_queryset(self):
        params = self.request.query_params
        articles = _help(self.request)
        if params.get("category"):
            articles = articles.filter(category=params["category"])
        if params.get("q"):
            for word in params["q"].split()[:8]:
                articles = articles.filter(Q(title__icontains=word) | Q(body__icontains=word))
        if params.get("page"):
            return [a for a in articles if matches_page(a.pages, params["page"])]
        return articles

    @extend_schema(parameters=[
        OpenApiParameter("q", str),
        OpenApiParameter("category", str, enum=["faq", "guide", "tutorial"]),
        OpenApiParameter("page", str, description="A console path, e.g. /moderation"),
    ])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class HelpDetailView(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = HelpSerializer
    lookup_field = "slug"

    def get_queryset(self):
        return _help(self.request)
