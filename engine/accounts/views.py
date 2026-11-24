"""Who is signed in. The console calls this on load to decide what to show.

Sign-up, sign-in, email verification and password reset are allauth's own pages under
/accounts/. The console never handles passwords: it sends people there and reads this.
"""
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .roles import role_of

MeSerializer = inline_serializer(
    name="Me",
    fields={
        "authenticated": serializers.BooleanField(),
        "email": serializers.EmailField(allow_null=True),
        "name": serializers.CharField(allow_null=True),
        "role": serializers.ChoiceField(choices=["Admin", "Moderator", "User"], allow_null=True),
    },
)


class MeView(APIView):
    # Public visitors may use the dashboard, so "not signed in" is an answer, not an error.
    permission_classes = [AllowAny]

    @extend_schema(responses=MeSerializer)
    def get(self, request: Request) -> Response:
        user = request.user
        if not user.is_authenticated:
            return Response({"authenticated": False, "email": None, "name": None, "role": None})
        return Response({
            "authenticated": True,
            "email": user.email or None,
            "name": user.get_full_name() or user.get_username(),
            "role": role_of(user),
        })
