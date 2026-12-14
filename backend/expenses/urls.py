from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .auth_views import csrf_token_view, login_view, logout_view, me_view
from .views import (
    ExpenseClaimViewSet,
    MembershipViewSet,
    OrganizationViewSet,
    SubscriptionPlanViewSet,
)

router = DefaultRouter()
router.register(r"organizations", OrganizationViewSet, basename="organization")
router.register(r"memberships", MembershipViewSet, basename="membership")
router.register(r"subscriptions", SubscriptionPlanViewSet, basename="subscription")
router.register(r"claims", ExpenseClaimViewSet, basename="claim")

urlpatterns = [
    path("auth/csrf/", csrf_token_view, name="csrf-token"),
    path("auth/login/", login_view, name="api-login"),
    path("auth/logout/", logout_view, name="api-logout"),
    path("auth/me/", me_view, name="api-me"),
    path("", include(router.urls)),
]