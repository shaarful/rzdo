"""REST API views for source CRUD.

A test-crawl + accessibility check must happen on create before activating the
source — to be added once fetchers and pipeline are wired up.
"""
from rest_framework import viewsets

from accounts.permissions import IsSystemAdmin

from .models import Source
from .serializers import SourceSerializer


class SourceViewSet(viewsets.ModelViewSet):
    """Source configuration is for system administrators; everyone else gets 403 (FR-02)."""

    permission_classes = [IsSystemAdmin]
    queryset = Source.objects.all()
    serializer_class = SourceSerializer
