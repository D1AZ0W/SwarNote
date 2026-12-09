from django.urls import path

from patients.views import (
    PatientDetailView,
    PatientListCreateView,
    PatientSummaryView,
    PatientVisitCreateView,
    VisitDetailView,
    VisitExportView,
    VisitReopenView,
    VisitSignView,
)

urlpatterns = [
    path("patients/", PatientListCreateView.as_view(), name="patient-list-create"),
    path("patients/<uuid:patient_id>/", PatientDetailView.as_view(), name="patient-detail"),
    path(
        "patients/<uuid:patient_id>/summary/",
        PatientSummaryView.as_view(),
        name="patient-summary",
    ),
    path(
        "patients/<uuid:patient_id>/visits/",
        PatientVisitCreateView.as_view(),
        name="patient-visit-create",
    ),
    path("visits/<uuid:visit_id>/", VisitDetailView.as_view(), name="visit-detail"),
    path("visits/<uuid:visit_id>/sign/", VisitSignView.as_view(), name="visit-sign"),
    path("visits/<uuid:visit_id>/reopen/", VisitReopenView.as_view(), name="visit-reopen"),
    path("visits/<uuid:visit_id>/export/", VisitExportView.as_view(), name="visit-export"),
]
