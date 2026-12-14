from django.core.exceptions import PermissionDenied, ValidationError
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from .models import ExpenseClaim, Membership, Organization, SubscriptionPlan
from .permissions import IsOrganizationAdminOrManager
from .serializers import (
    ExpenseClaimCreateSerializer,
    ExpenseClaimSerializer,
    ExpenseReviewSerializer,
    MembershipSerializer,
    OrganizationSerializer,
    SubscriptionPlanSerializer,
)
from .services import create_expense_claim, review_expense_claim


class OrganizationViewSet(viewsets.ModelViewSet):
    serializer_class = OrganizationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Organization.objects.filter(memberships__user=self.request.user).distinct()

    def perform_create(self, serializer):
        org = serializer.save()
        Membership.objects.create(
            user=self.request.user,
            organization=org,
            role=Membership.Role.ADMIN,
        )


class MembershipViewSet(viewsets.ModelViewSet):
    serializer_class = MembershipSerializer
    permission_classes = [IsAuthenticated, IsOrganizationAdminOrManager]

    def get_queryset(self):
        admin_org_ids = Membership.objects.filter(
            user=self.request.user,
            role__in=[Membership.Role.ADMIN, Membership.Role.MANAGER],
        ).values_list("organization_id", flat=True)
        return Membership.objects.select_related("user", "organization").filter(
            organization_id__in=admin_org_ids
        )


class SubscriptionPlanViewSet(viewsets.ModelViewSet):
    serializer_class = SubscriptionPlanSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        org_ids = Membership.objects.filter(user=self.request.user).values_list(
            "organization_id", flat=True
        )
        qs = SubscriptionPlan.objects.select_related("organization").filter(
            organization_id__in=org_ids
        )
        is_active = self.request.query_params.get("is_active")
        if is_active in {"true", "false"}:
            qs = qs.filter(is_active=(is_active == "true"))
        return qs


class ExpenseClaimViewSet(viewsets.ModelViewSet):
    serializer_class = ExpenseClaimSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        org_ids = Membership.objects.filter(user=self.request.user).values_list(
            "organization_id", flat=True
        )
        qs = ExpenseClaim.objects.select_related(
            "organization", "submitted_by", "reviewed_by"
        ).filter(organization_id__in=org_ids)

        status_filter = self.request.query_params.get("status")
        if status_filter in ExpenseClaim.Status.values:
            qs = qs.filter(status=status_filter)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = ExpenseClaimCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            claim, created = create_expense_claim(
                user=request.user,
                organization_id=data["organization"],
                title=data["title"],
                amount=data["amount"],
                idempotency_key=data["idempotency_key"],
            )
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": exc.messages}, status=status.HTTP_400_BAD_REQUEST)

        output = ExpenseClaimSerializer(claim)
        http_status = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(output.data, status=http_status)

    @action(detail=True, methods=["post"], url_path="review")
    def review(self, request, pk=None):
        serializer = ExpenseReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            claim = review_expense_claim(
                reviewer=request.user,
                claim_id=pk,
                decision=serializer.validated_data["decision"],
                review_note=serializer.validated_data.get("review_note", ""),
            )
        except ExpenseClaim.DoesNotExist as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        except PermissionDenied as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValidationError as exc:
            return Response({"detail": exc.messages}, status=status.HTTP_400_BAD_REQUEST)

        return Response(ExpenseClaimSerializer(claim).data, status=status.HTTP_200_OK)