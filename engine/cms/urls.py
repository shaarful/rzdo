from django.urls import path

from . import views

urlpatterns = [
    path("news/", views.NewsListView.as_view(), name="news"),
    path("news/<slug:slug>/", views.NewsDetailView.as_view(), name="news-detail"),
    path("help/", views.HelpListView.as_view(), name="help"),
    path("help/<slug:slug>/", views.HelpDetailView.as_view(), name="help-detail"),
]
