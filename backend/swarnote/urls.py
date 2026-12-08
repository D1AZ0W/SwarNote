from django.urls import include, path

urlpatterns = [
    path("api/", include("core.urls")),
    path("api/", include("consultations.urls")),
    path("api/", include("patients.urls")),
]
