from django.contrib import admin
from .models import ExpenseClaim, Membership, Organization, SubscriptionPlan

admin.site.register(Organization)
admin.site.register(Membership)
admin.site.register(SubscriptionPlan)
admin.site.register(ExpenseClaim)