from django.urls import path

from . import views

urlpatterns = [
    path("", views.ReportListView.as_view(), name="reports"),
    path("<int:pk>/download/", views.download, name="report-download"),
]
