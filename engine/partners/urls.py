from django.urls import path

from . import views

urlpatterns = [
    path("access/", views.AccessView.as_view(), name="partner-access"),
    path("access/key/", views.create_key, name="partner-key"),
    path("events/", views.PartnerEventsView.as_view(), name="partner-events"),
    path("events.rss", views.EventsFeed(), name="partner-rss"),
]
