from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("newsletters/manage", views.ManageNewsletterViewSet, basename="newsletter-manage")

urlpatterns = [
    path("subscription/", views.SubscriptionView.as_view(), name="alert-subscription"),
    path("unsubscribe/", views.unsubscribe, name="alert-unsubscribe"),
    path("newsletters/", views.NewsletterArchiveView.as_view(), name="newsletters"),
    path("newsletters/<int:pk>/", views.NewsletterDetailView.as_view(), name="newsletter"),
    path("newsletters/<int:pk>/charts/<str:name>.png", views.newsletter_chart,
         name="newsletter-chart"),
    *router.urls,
]
