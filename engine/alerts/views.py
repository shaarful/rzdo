"""Alert subscriptions (FR-20, FR-21) and the public newsletter archive."""
from __future__ import annotations

from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import generics, serializers, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response

from accounts.permissions import IsModerator, IsSignedIn
from accounts.roles import MODERATOR, has_role

from .models import Newsletter, Subscription


class SubscriptionSerializer(serializers.ModelSerializer):
    diseases = serializers.ListField(child=serializers.CharField(), required=False)
    countries = serializers.ListField(child=serializers.CharField(), required=False)
    email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = Subscription
        fields = ("email", "digest_enabled", "newsletter_enabled", "diseases", "countries",
                  "updated_at")
        read_only_fields = ("email", "updated_at")


class SubscriptionView(generics.RetrieveUpdateAPIView):
    """The signed-in user's own alert preferences."""

    permission_classes = [IsSignedIn]
    serializer_class = SubscriptionSerializer
    http_method_names = ["get", "put", "patch"]

    def get_object(self) -> Subscription:
        subscription, _ = Subscription.objects.get_or_create(user=self.request.user)
        return subscription


@extend_schema(
    request=inline_serializer("Unsubscribe", {
        "token": serializers.CharField(),
        "list": serializers.ChoiceField(choices=["digest", "newsletter", "all"]),
    }),
    responses=inline_serializer("Unsubscribed", {"email": serializers.CharField()}),
)
@api_view(["POST"])
@permission_classes([AllowAny])
def unsubscribe(request: Request) -> Response:
    """One-click unsubscribe from an email link; the token identifies the subscription."""
    token = str(request.data.get("token", ""))
    which = request.data.get("list", "all")
    subscription = Subscription.objects.filter(unsubscribe_token=token).select_related(
        "user",
    ).first()
    if not token or subscription is None:
        return Response({"detail": "This unsubscribe link is not valid."}, status=404)
    if which in ("digest", "all"):
        subscription.digest_enabled = False
    if which in ("newsletter", "all"):
        subscription.newsletter_enabled = False
    subscription.save(update_fields=["digest_enabled", "newsletter_enabled", "updated_at"])
    email = subscription.user.email
    masked = email[:2] + "…" + email[email.find("@"):] if "@" in email else ""
    return Response({"email": masked})


class NewsletterSerializer(serializers.ModelSerializer):
    html = serializers.SerializerMethodField()
    diseases = serializers.ListField(child=serializers.CharField(), read_only=True)

    class Meta:
        model = Newsletter
        fields = ("id", "title", "period_start", "period_end", "diseases", "sent_at", "html")
        read_only_fields = fields

    def get_html(self, newsletter: Newsletter) -> str:
        from .newsletter import render_web

        return render_web(newsletter)


class NewsletterListSerializer(serializers.ModelSerializer):
    diseases = serializers.ListField(child=serializers.CharField(), read_only=True)

    class Meta:
        model = Newsletter
        fields = ("id", "title", "period_start", "period_end", "diseases", "sent_at")
        read_only_fields = fields


class NewsletterArchiveView(generics.ListAPIView):
    """Sent newsletters, for everyone (the "view online" link in each email)."""

    permission_classes = [AllowAny]
    serializer_class = NewsletterListSerializer
    queryset = Newsletter.objects.filter(status=Newsletter.Status.SENT).order_by("-sent_at")


class NewsletterDetailView(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = NewsletterSerializer
    queryset = Newsletter.objects.filter(status=Newsletter.Status.SENT)


# --- Newsletters for moderators (FR-21) -----------------------------------------------

class NewsletterDraftSerializer(serializers.ModelSerializer):
    diseases = serializers.ListField(child=serializers.CharField(), required=False)
    title = serializers.CharField(required=False, allow_blank=True, max_length=255)

    class Meta:
        model = Newsletter
        fields = ("id", "title", "period_start", "period_end", "diseases", "introduction",
                  "status", "sent_at", "recipients", "created_at", "updated_at")
        read_only_fields = ("id", "status", "sent_at", "recipients", "created_at",
                            "updated_at")

    def update(self, instance, validated_data):
        """A title nobody wrote follows the period when the dates change."""
        from .newsletter import default_title

        if ("title" not in validated_data
                or validated_data["title"] == instance.title) and instance.title == default_title(
                    instance.period_start, instance.period_end):
            validated_data["title"] = default_title(
                validated_data.get("period_start", instance.period_start),
                validated_data.get("period_end", instance.period_end),
            )
        return super().update(instance, validated_data)

    def validate(self, attrs):
        start = attrs.get("period_start", getattr(self.instance, "period_start", None))
        end = attrs.get("period_end", getattr(self.instance, "period_end", None))
        if start and end and start > end:
            raise serializers.ValidationError("The period starts after it ends.")
        if self.instance is not None and self.instance.status == Newsletter.Status.SENT:
            raise serializers.ValidationError("A sent newsletter cannot be changed.")
        return attrs


class ManageNewsletterViewSet(viewsets.ModelViewSet):
    """Drafts and sent newsletters. Moderators write the introduction and send."""

    permission_classes = [IsModerator]
    serializer_class = NewsletterDraftSerializer
    queryset = Newsletter.objects.all()
    http_method_names = ["get", "post", "patch", "delete"]

    def perform_create(self, serializer):
        from .newsletter import default_title

        data = serializer.validated_data
        serializer.save(
            created_by=self.request.user,
            title=data.get("title") or default_title(data["period_start"], data["period_end"]),
        )

    def perform_destroy(self, instance):
        if instance.status == Newsletter.Status.SENT:
            raise ValidationError("A sent newsletter is kept in the archive.")
        instance.delete()

    @extend_schema(
        responses=inline_serializer("NewsletterPreview", {"html": serializers.CharField()}),
    )
    @action(detail=True, methods=["get"])
    def preview(self, request, pk=None):
        from .newsletter import render_web

        return Response({"html": render_web(self.get_object())})

    @extend_schema(request=None, responses=NewsletterDraftSerializer)
    @action(detail=True, methods=["post"])
    def send(self, request, pk=None):
        from .newsletter import send

        newsletter = self.get_object()
        if newsletter.status == Newsletter.Status.SENT:
            return Response({"detail": "This newsletter was already sent."}, status=400)
        send(newsletter, request.user)
        return Response(NewsletterDraftSerializer(newsletter).data)


def newsletter_chart(request, pk: int, name: str) -> HttpResponse:
    """Chart images used in newsletter emails and pages. Drafts only for moderators."""
    from .newsletter import CHARTS, chart_png

    newsletter = get_object_or_404(Newsletter, pk=pk)
    if newsletter.status != Newsletter.Status.SENT and not has_role(request.user, MODERATOR):
        raise Http404
    if name not in CHARTS:
        raise Http404
    response = HttpResponse(chart_png(newsletter, name), content_type="image/png")
    response["Cache-Control"] = "public, max-age=86400"
    return response
