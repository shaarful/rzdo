"""Situation reports API (FR-15): everyone can list and download; moderators generate."""
from __future__ import annotations

from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.permissions import AllowAny

from accounts.permissions import IsModerator

from .models import SituationReport
from .services import request_report


class ReportSerializer(serializers.ModelSerializer):
    diseases = serializers.ListField(child=serializers.CharField(), required=False)
    countries = serializers.ListField(child=serializers.CharField(), required=False)
    download_url = serializers.SerializerMethodField()
    scheduled = serializers.SerializerMethodField()
    title = serializers.CharField(required=False, allow_blank=True, max_length=255)

    class Meta:
        model = SituationReport
        fields = ("id", "title", "diseases", "countries", "period_start", "period_end",
                  "status", "size", "error", "scheduled", "created_at", "generated_at",
                  "download_url")
        read_only_fields = ("id", "status", "size", "error", "scheduled", "created_at",
                            "generated_at", "download_url")

    def get_download_url(self, report: SituationReport) -> str | None:
        if report.status != SituationReport.Status.READY:
            return None
        return f"/api/v1/reports/{report.pk}/download/"

    def get_scheduled(self, report: SituationReport) -> bool:
        return report.schedule_id is not None

    def validate(self, attrs):
        if attrs["period_start"] > attrs["period_end"]:
            raise serializers.ValidationError("The period starts after it ends.")
        if (attrs["period_end"] - attrs["period_start"]).days > 3 * 366:
            raise serializers.ValidationError("A report can cover at most three years.")
        return attrs


class ReportListView(generics.ListCreateAPIView):
    """GET: ready reports, newest first (public). POST: generate one now (moderators)."""

    serializer_class = ReportSerializer

    def get_permissions(self):
        return [IsModerator()] if self.request.method == "POST" else [AllowAny()]

    def get_queryset(self):
        reports = SituationReport.objects.all()
        if not (self.request.user.is_authenticated
                and IsModerator().has_permission(self.request, self)):
            reports = reports.filter(status=SituationReport.Status.READY)
        return reports

    @extend_schema(responses={201: ReportSerializer})
    def post(self, request, *args, **kwargs):
        return super().post(request, *args, **kwargs)

    def perform_create(self, serializer):
        data = serializer.validated_data
        report = request_report(
            diseases=data.get("diseases", []), countries=data.get("countries", []),
            start=data["period_start"], end=data["period_end"], title=data.get("title", ""),
            user=self.request.user,
        )
        serializer.instance = report


def download(request, pk: int) -> FileResponse:
    report = get_object_or_404(SituationReport, pk=pk, status=SituationReport.Status.READY)
    if not report.file:
        raise Http404
    response = FileResponse(report.file.open("rb"), content_type="application/pdf",
                            as_attachment=request.GET.get("inline") != "1",
                            filename=f"{report.title}.pdf".replace("/", "-"))
    response["Cache-Control"] = "private, max-age=3600"
    return response
