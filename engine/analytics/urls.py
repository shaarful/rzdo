"""Public dashboard API: /api/v1/analytics/."""
from django.urls import path

from . import views

urlpatterns = [
    path("events/", views.EventListView.as_view(), name="analytics-events"),
    path("events/<int:pk>/", views.EventDetailView.as_view(), name="analytics-event"),
    path("summary/", views.summary, name="analytics-summary"),
    path("epicurve/", views.epi_curve, name="analytics-epicurve"),
    path("map/", views.map_points, name="analytics-map"),
    path("options/", views.filter_options, name="analytics-options"),
    path("export.csv", views.export_csv, name="analytics-export-csv"),
    path("export.json", views.export_json, name="analytics-export-json"),
]
