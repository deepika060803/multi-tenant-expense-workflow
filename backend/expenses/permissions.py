from rest_framework.permissions import BasePermission
from .models import Membership


class IsOrganizationAdminOrManager(BasePermission):
    message = "Only organization Admins or Managers can perform this action."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        org_id = request.data.get("organization") or request.query_params.get("organization")
        if org_id:
            return Membership.objects.filter(
                user=request.user,
                organization_id=org_id,
                role__in=[Membership.Role.ADMIN, Membership.Role.MANAGER],
            ).exists()
        return Membership.objects.filter(
            user=request.user,
            role__in=[Membership.Role.ADMIN, Membership.Role.MANAGER],
        ).exists()