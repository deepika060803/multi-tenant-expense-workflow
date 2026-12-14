from decimal import Decimal
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import models, transaction
from django.utils import timezone
from .models import ExpenseClaim, Membership, Organization


def get_membership_or_403(user, organization_id):
    membership = (
        Membership.objects.select_related("organization", "user")
        .filter(user=user, organization_id=organization_id)
        .first()
    )
    if not membership:
        raise PermissionDenied("You do not belong to this organization.")
    return membership


@transaction.atomic
def create_expense_claim(user, organization_id, title, amount, idempotency_key):
    membership = get_membership_or_403(user, organization_id)

    existing = ExpenseClaim.objects.filter(idempotency_key=idempotency_key).first()
    if existing:
        if existing.organization_id != membership.organization_id:
            raise ValidationError("Idempotency key belongs to a different organization.")
        return existing, False

    claim = ExpenseClaim.objects.create(
        organization=membership.organization,
        submitted_by=user,
        title=title,
        amount=amount,
        idempotency_key=idempotency_key,
    )
    return claim, True


@transaction.atomic
def review_expense_claim(reviewer, claim_id, decision, review_note=""):
    claim = (
        ExpenseClaim.objects.select_for_update()
        .select_related("organization", "submitted_by")
        .filter(pk=claim_id)
        .first()
    )
    if not claim:
        raise ExpenseClaim.DoesNotExist("Expense claim not found.")

    membership = get_membership_or_403(reviewer, claim.organization_id)
    if membership.role not in {Membership.Role.ADMIN, Membership.Role.MANAGER}:
        raise PermissionDenied("Only Admin or Manager roles can review expense claims.")

    if claim.status != ExpenseClaim.Status.PENDING:
        raise ValidationError(f"Claim is already {claim.status.lower()} and cannot be modified.")

    if decision == ExpenseClaim.Status.APPROVED:
        org = Organization.objects.select_for_update().get(pk=claim.organization_id)
        approved_total = (
            ExpenseClaim.objects.filter(
                organization=org,
                status=ExpenseClaim.Status.APPROVED,
            )
            .aggregate(total=models.Sum("amount"))["total"]
            or Decimal("0.00")
        )
        if approved_total + claim.amount > org.monthly_budget_limit:
            raise ValidationError("Approving this claim exceeds the organization's budget limit.")

    claim.status = decision
    claim.reviewed_by = reviewer
    claim.review_note = review_note
    claim.reviewed_at = timezone.now()
    claim.save(update_fields=["status", "reviewed_by", "review_note", "reviewed_at"])
    return claim