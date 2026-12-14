from datetime import date, timedelta
from decimal import Decimal
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from .models import ExpenseClaim, Membership, Organization, SubscriptionPlan

User = get_user_model()


def _extract_results(data):
    if isinstance(data, dict) and "results" in data:
        return data["results"]
    return data


class WorkflowEngineAPITests(APITestCase):
    def setUp(self):
        self.admin_user = User.objects.create_user(
            username="admin1",
            password="Password@123",
        )
        self.member_user = User.objects.create_user(
            username="member1",
            password="Password@123",
        )
        self.outsider_user = User.objects.create_user(
            username="outsider1",
            password="Password@123",
        )

        self.org = Organization.objects.create(
            name="Acme Cloud",
            monthly_budget_limit=Decimal("1000.00"),
        )
        Membership.objects.create(
            user=self.admin_user,
            organization=self.org,
            role=Membership.Role.ADMIN,
        )
        Membership.objects.create(
            user=self.member_user,
            organization=self.org,
            role=Membership.Role.MEMBER,
        )

        self.client.force_authenticate(user=self.admin_user)

    def test_organization_list_scoped_to_membership(self):
        other_org = Organization.objects.create(
            name="Private Org",
            monthly_budget_limit=Decimal("5000.00"),
        )
        url = reverse("organization-list")
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        items = _extract_results(response.data)
        org_ids = [item["id"] for item in items]
        self.assertIn(self.org.id, org_ids)
        self.assertNotIn(other_org.id, org_ids)

    def test_idempotent_expense_claim_creation(self):
        url = reverse("claim-list")
        payload = {
            "organization": self.org.id,
            "title": "Cloud Hosting",
            "amount": "250.00",
            "idempotency_key": "idem-hosting-001",
        }

        first = self.client.post(url, payload, format="json")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)

        second = self.client.post(url, payload, format="json")
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual(ExpenseClaim.objects.filter(organization=self.org).count(), 1)

    def test_approve_claim_within_and_exceeding_budget(self):
        claim_list_url = reverse("claim-list")
        c1 = self.client.post(
            claim_list_url,
            {
                "organization": self.org.id,
                "title": "Team Offsite",
                "amount": "700.00",
                "idempotency_key": "idem-budget-1",
            },
            format="json",
        ).data

        c2 = self.client.post(
            claim_list_url,
            {
                "organization": self.org.id,
                "title": "Extra Hardware",
                "amount": "400.00",
                "idempotency_key": "idem-budget-2",
            },
            format="json",
        ).data

        review_c1 = reverse("claim-review", args=[c1["id"]])
        res1 = self.client.post(review_c1, {"decision": "APPROVED"}, format="json")
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertEqual(res1.data["status"], ExpenseClaim.Status.APPROVED)

        review_c2 = reverse("claim-review", args=[c2["id"]])
        res2 = self.client.post(review_c2, {"decision": "APPROVED"}, format="json")
        self.assertEqual(res2.status_code, status.HTTP_400_BAD_REQUEST)

        claim_2_db = ExpenseClaim.objects.get(pk=c2["id"])
        self.assertEqual(claim_2_db.status, ExpenseClaim.Status.PENDING)

    def test_member_cannot_review_claim(self):
        claim = ExpenseClaim.objects.create(
            organization=self.org,
            submitted_by=self.member_user,
            title="Travel Ticket",
            amount=Decimal("150.00"),
            idempotency_key="idem-role-check",
        )

        self.client.force_authenticate(user=self.member_user)
        review_url = reverse("claim-review", args=[claim.id])
        response = self.client.post(review_url, {"decision": "APPROVED"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_multiple_subscriptions_and_yearly_cycle(self):
        url = reverse("subscription-list")
        next_date = (date.today() + timedelta(days=30)).isoformat()

        r1 = self.client.post(
            url,
            {
                "organization": self.org.id,
                "vendor_name": "GitHub",
                "amount": "19.00",
                "billing_cycle": "MONTHLY",
                "next_billing_date": next_date,
                "is_active": True,
            },
            format="json",
        )
        self.assertEqual(r1.status_code, status.HTTP_201_CREATED, msg=r1.data)

        r2 = self.client.post(
            url,
            {
                "organization": self.org.id,
                "vendor_name": "Figma",
                "amount": "180.00",
                "billing_cycle": "YEARLY",
                "next_billing_date": next_date,
                "is_active": True,
            },
            format="json",
        )
        if r2.status_code == status.HTTP_400_BAD_REQUEST:
            r2 = self.client.post(
                url,
                {
                    "organization": self.org.id,
                    "vendor_name": "Figma",
                    "amount": "180.00",
                    "billing_cycle": "ANNUAL",
                    "next_billing_date": next_date,
                    "is_active": True,
                },
                format="json",
            )

        self.assertEqual(r2.status_code, status.HTTP_201_CREATED, msg=r2.data)
        self.assertEqual(SubscriptionPlan.objects.filter(organization=self.org).count(), 2)