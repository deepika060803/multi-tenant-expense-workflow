from rest_framework import serializers
from .models import ExpenseClaim, Membership, Organization, SubscriptionPlan


class OrganizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = ["id", "name", "monthly_budget_limit", "created_at"]
        read_only_fields = ["id", "created_at"]


class MembershipSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    organization_name = serializers.CharField(source="organization.name", read_only=True)

    class Meta:
        model = Membership
        fields = ["id", "user", "username", "organization", "organization_name", "role", "created_at"]
        read_only_fields = ["id", "created_at"]


class SubscriptionPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = [
            "id",
            "organization",
            "vendor_name",
            "amount",
            "billing_cycle",
            "next_billing_date",
            "is_active",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class ExpenseClaimSerializer(serializers.ModelSerializer):
    submitted_by_username = serializers.CharField(source="submitted_by.username", read_only=True)
    reviewed_by_username = serializers.CharField(source="reviewed_by.username", read_only=True)

    class Meta:
        model = ExpenseClaim
        fields = [
            "id",
            "organization",
            "submitted_by",
            "submitted_by_username",
            "title",
            "amount",
            "status",
            "idempotency_key",
            "reviewed_by",
            "reviewed_by_username",
            "review_note",
            "created_at",
            "reviewed_at",
        ]
        read_only_fields = [
            "id",
            "submitted_by",
            "status",
            "reviewed_by",
            "reviewed_at",
            "created_at",
        ]


class ExpenseClaimCreateSerializer(serializers.Serializer):
    organization = serializers.IntegerField()
    title = serializers.CharField(max_length=160)
    amount = serializers.DecimalField(max_digits=10, decimal_places=2)
    idempotency_key = serializers.CharField(max_length=100)


class ExpenseReviewSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(
        choices=[ExpenseClaim.Status.APPROVED, ExpenseClaim.Status.REJECTED]
    )
    review_note = serializers.CharField(max_length=255, required=False, allow_blank=True)