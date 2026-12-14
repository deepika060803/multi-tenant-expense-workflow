# Multi-Tenant Expense & Subscription Workflow Engine

A full-stack web application built with **Django**, **Django REST Framework (DRF)**, and **React + Vite**, designed to support multi-tenant organization workflows, idempotent expense claim submissions, atomic monthly budget enforcement, role-based claim reviews, and recurring subscription tracking.

## Tech Stack

- **Backend:** Python 3, Django 5, Django REST Framework, SQLite (local development)
- **Frontend:** React, Vite, Fetch API with session & CSRF token handling
- **Authentication & Routing:** Django session authentication, `X-CSRFToken` header handling, Vite dev proxy (`/api` -> `http://127.0.0.1:8000`)

## Key Features

- **Multi-Tenant Organizations & Memberships:** Scopes organizations, expense claims, and subscriptions to authenticated users and organization memberships (`ADMIN`, `MANAGER`, `MEMBER`).
- **Idempotent Expense Claims:** Prevents duplicate claim creation on retries or double submissions using `idempotency_key`.
- **Atomic Budget Enforcement:** Uses `transaction.atomic()` and `select_for_update()` during claim reviews (`APPROVED` / `REJECTED`) so approving a claim cannot exceed `monthly_budget_limit`.
- **Subscription Management:** Tracks vendor subscriptions per organization across billing cycles with active status indicators and history views.
- **Automated API Tests:** Includes a Django `APITestCase` suite in `backend/expenses/tests.py` covering tenant scoping, idempotency, budget limits, role permissions, and subscriptions.

## Project Structure

```text
projects1/
├── .gitignore
├── README.md
├── backend/
│   ├── manage.py
│   ├── config/
│   └── expenses/
│       ├── models.py
│       ├── serializers.py
│       ├── views.py
│       ├── services.py
│       ├── permissions.py
│       ├── auth_views.py
│       ├── urls.py
│       └── tests.py
└── frontend/
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── styles.css
        └── api/
            └── client.js