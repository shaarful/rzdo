from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("events", views.ModerationEventViewSet, basename="moderation-event")

urlpatterns = [
    path("summary/", views.summary, name="moderation-summary"),
    path("diseases/", views.diseases, name="moderation-diseases"),
    path("duplicates/<int:pk>/dismiss/", views.dismiss_duplicate, name="moderation-dismiss"),
    *router.urls,
]
