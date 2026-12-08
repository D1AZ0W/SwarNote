from django.urls import path

from consultations.views import (
    DemoSampleAudioView,
    DemoSampleListView,
    ProcessConsultationView,
)

app_name = "consultations"

urlpatterns = [
    path(
        "consultations/process/",
        ProcessConsultationView.as_view(),
        name="process-consultation",
    ),
    path(
        "demo/samples/",
        DemoSampleListView.as_view(),
        name="demo-samples-list",
    ),
    path(
        "demo/samples/<str:sample_id>/audio/",
        DemoSampleAudioView.as_view(),
        name="demo-sample-audio",
    ),
]
