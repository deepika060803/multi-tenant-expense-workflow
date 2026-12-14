import React, { useEffect, useState } from "react";
import { apiRequest, ensureCsrfToken } from "./api/client.js";

function matchesOrg(item, orgId) {
  if (!orgId) return true;
  if (item.organization === undefined || item.organization === null) return true;
  const itemOrgId =
    typeof item.organization === "object" ? item.organization.id : item.organization;
  return String(itemOrgId) === String(orgId);
}

function generateIdempotencyKey() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatApiError(err, fallback) {
  const msg = err?.message || "";
  if (!msg) return fallback;
  return msg;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [username, setUsername] = useState("admin1");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [subError, setSubError] = useState("");
  const [notice, setNotice] = useState("");

  const [organizations, setOrganizations] = useState([]);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [orgName, setOrgName] = useState("");
  const [orgBudget, setOrgBudget] = useState("50000.00");

  const [allOrgClaims, setAllOrgClaims] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [claimTitle, setClaimTitle] = useState("");
  const [claimAmount, setClaimAmount] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");

  const [subscriptions, setSubscriptions] = useState([]);
  const [vendorName, setVendorName] = useState("");
  const [subAmount, setSubAmount] = useState("");
  const [billingCycle, setBillingCycle] = useState("MONTHLY");
  const [nextBillingDate, setNextBillingDate] = useState("");
  const [subActive, setSubActive] = useState(true);

  async function loadSession() {
    setCheckingAuth(true);
    setError("");
    try {
      await ensureCsrfToken();
      const me = await apiRequest("/auth/me/", { method: "GET" });
      setUser(me);
      await loadOrganizations();
    } catch (err) {
      const msg = err.message || "";
      if (
        msg.includes("403") ||
        msg.includes("401") ||
        msg.toLowerCase().includes("credentials") ||
        msg.toLowerCase().includes("authentication")
      ) {
        setUser(null);
      } else {
        setUser(null);
        setError(formatApiError(err, "Failed to verify session."));
      }
    } finally {
      setCheckingAuth(false);
    }
  }

  async function loadOrganizations() {
    const data = await apiRequest("/organizations/", { method: "GET" });
    const list = Array.isArray(data) ? data : data.results || [];
    setOrganizations(list);
    if (list.length > 0) {
      const targetId = selectedOrgId || String(list[0].id);
      setSelectedOrgId(targetId);
      await loadOrgDetails(targetId);
    } else {
      setSelectedOrgId("");
      setAllOrgClaims([]);
      setSubscriptions([]);
    }
  }

  async function loadOrgDetails(orgId) {
    if (!orgId) return;
    const [claimsData, subsData] = await Promise.all([
      apiRequest("/claims/", { method: "GET" }),
      apiRequest("/subscriptions/", { method: "GET" }),
    ]);

    const rawClaims = Array.isArray(claimsData) ? claimsData : claimsData.results || [];
    const orgClaims = rawClaims.filter((c) => matchesOrg(c, orgId));

    const rawSubs = Array.isArray(subsData) ? subsData : subsData.results || [];
    const orgSubs = rawSubs.filter((s) => matchesOrg(s, orgId));

    setAllOrgClaims(orgClaims);
    setSubscriptions(orgSubs);
  }

  useEffect(() => {
    loadSession();
  }, []);

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    setSubError("");
    setNotice("");
    try {
      await ensureCsrfToken();
      const data = await apiRequest("/auth/login/", {
        method: "POST",
        body: JSON.stringify({ username: username.trim(), password }),
      });
      setUser(data.user || { username: username.trim() });
      setPassword("");
      await loadOrganizations();
    } catch (err) {
      setError(formatApiError(err, "Login failed."));
    }
  }

  async function handleLogout() {
    setError("");
    setSubError("");
    setNotice("");
    try {
      await apiRequest("/auth/logout/", { method: "POST" });
    } catch {
      // Ignore logout error and clear local state
    }
    setUser(null);
    setOrganizations([]);
    setAllOrgClaims([]);
    setSubscriptions([]);
  }

  async function handleCreateOrg(e) {
    e.preventDefault();
    setError("");
    setSubError("");
    setNotice("");
    try {
      const created = await apiRequest("/organizations/", {
        method: "POST",
        body: JSON.stringify({
          name: orgName.trim(),
          monthly_budget_limit: orgBudget,
        }),
      });
      setOrgName("");
      setNotice(`Organization "${created.name}" created.`);
      const updated = await apiRequest("/organizations/", { method: "GET" });
      const list = Array.isArray(updated) ? updated : updated.results || [];
      setOrganizations(list);
      const nextId = String(created.id || list[0]?.id || "");
      setSelectedOrgId(nextId);
      if (nextId) {
        await loadOrgDetails(nextId);
      }
    } catch (err) {
      setError(formatApiError(err, "Could not create organization."));
    }
  }

  async function handleOrgChange(e) {
    const nextId = e.target.value;
    setSelectedOrgId(nextId);
    setError("");
    setSubError("");
    setNotice("");
    if (nextId) {
      try {
        await loadOrgDetails(nextId);
      } catch (err) {
        setError(formatApiError(err, "Failed to load organization data."));
      }
    } else {
      setAllOrgClaims([]);
      setSubscriptions([]);
    }
  }

  async function handleCreateClaim(e) {
    e.preventDefault();
    if (!selectedOrgId) {
      setError("Select or create an organization first.");
      return;
    }
    setError("");
    setNotice("");
    try {
      const key = idempotencyKey.trim() || generateIdempotencyKey();
      const payload = {
        organization: Number(selectedOrgId),
        title: claimTitle.trim(),
        amount: claimAmount,
        idempotency_key: key,
      };
      await apiRequest("/claims/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setClaimTitle("");
      setClaimAmount("");
      setIdempotencyKey("");
      setNotice("Expense claim submitted.");
      await loadOrgDetails(selectedOrgId);
    } catch (err) {
      setError(formatApiError(err, "Could not submit claim."));
    }
  }

  async function handleClaimAction(claimId, action) {
    setError("");
    setNotice("");
    const decision = action === "approve" ? "APPROVED" : "REJECTED";
    try {
      await apiRequest(`/claims/${claimId}/review/`, {
        method: "POST",
        body: JSON.stringify({ decision, review_note: "" }),
      });
      setNotice(`Claim ${decision.toLowerCase()}.`);
      await loadOrgDetails(selectedOrgId);
    } catch (err) {
      setError(formatApiError(err, `Could not ${action} claim.`));
    }
  }

  async function handleCreateSubscription(e) {
    e.preventDefault();
    if (!selectedOrgId) {
      const msg = "Select or create an organization first.";
      setError(msg);
      setSubError(msg);
      return;
    }
    setError("");
    setSubError("");
    setNotice("");

    const cycleCandidates =
      billingCycle === "YEARLY"
        ? ["YEARLY", "ANNUAL", "yearly", "annual"]
        : [billingCycle, billingCycle.toLowerCase()];

    let lastErr = null;
    for (const cycleValue of cycleCandidates) {
      try {
        await apiRequest("/subscriptions/", {
          method: "POST",
          body: JSON.stringify({
            organization: Number(selectedOrgId),
            vendor_name: vendorName.trim(),
            amount: subAmount,
            billing_cycle: cycleValue,
            next_billing_date: nextBillingDate,
            is_active: subActive,
          }),
        });
        setVendorName("");
        setSubAmount("");
        setNextBillingDate("");
        setSubActive(true);
        setNotice("Subscription plan added.");
        await loadOrgDetails(selectedOrgId);
        return;
      } catch (err) {
        lastErr = err;
        const msg = (err.message || "").toLowerCase();
        const looksLikeChoiceError =
          msg.includes("not a valid choice") || msg.includes("invalid choice");
        if (!looksLikeChoiceError && !msg.includes("400")) {
          break;
        }
      }
    }

    const msg = formatApiError(lastErr, "Could not create subscription.");
    setError(msg);
    setSubError(msg);
  }

  if (checkingAuth) {
    return (
      <div className="auth-wrapper">
        <div className="card">
          <p>Loading session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-wrapper">
        <form className="card auth-card" onSubmit={handleLogin}>
          <h1>Expense & Subscription Engine</h1>
          <p className="muted">Sign in with your Django user account to manage workflows.</p>
          {error && <div className="error-banner">{error}</div>}
          <label>
            Username
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="btn-primary">
            Sign In
          </button>
        </form>
      </div>
    );
  }

  const activeOrg = organizations.find((o) => String(o.id) === String(selectedOrgId));
  const budgetLimit =
    activeOrg?.monthly_budget_limit ?? activeOrg?.monthly_budget ?? null;

  const pendingCount = allOrgClaims.filter((c) => c.status === "PENDING").length;
  const approvedCount = allOrgClaims.filter((c) => c.status === "APPROVED").length;
  const rejectedCount = allOrgClaims.filter((c) => c.status === "REJECTED").length;

  const visibleClaims = statusFilter
    ? allOrgClaims.filter((c) => c.status === statusFilter)
    : allOrgClaims;

  return (
    <div className="container">
      <header className="topbar">
        <div>
          <h1>Expense & Subscription Workflow Engine</h1>
          <p className="muted">Signed in as {user.username}</p>
        </div>
        <div className="actions-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadOrganizations()}
          >
            Refresh
          </button>
          <button type="button" className="btn-danger" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
      </header>

      {error && <div className="error-banner">{error}</div>}
      {notice && <div className="notice-banner">{notice}</div>}

      <div className="grid-2">
        <section className="card">
          <h2>Active Organization</h2>
          <label>
            Select Organization
            <select value={selectedOrgId} onChange={handleOrgChange}>
              <option value="">-- Choose Organization --</option>
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </label>

          {activeOrg && budgetLimit !== null && (
            <div className="stats-box">
              <div>
                Monthly Budget Limit: <strong>{budgetLimit}</strong>
              </div>
              <div>
                Claims: <strong>{pendingCount}</strong> Pending ·{" "}
                <strong>{approvedCount}</strong> Approved ·{" "}
                <strong>{rejectedCount}</strong> Rejected
              </div>
            </div>
          )}

          <hr className="divider" />
          <h3>New Organization</h3>
          <form onSubmit={handleCreateOrg} className="stack">
            <input
              type="text"
              placeholder="Organization name (e.g. Acme Cloud)"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              required
            />
            <input
              type="number"
              step="0.01"
              placeholder="Monthly budget limit (e.g. 50000.00)"
              value={orgBudget}
              onChange={(e) => setOrgBudget(e.target.value)}
              required
            />
            <button type="submit" className="btn-primary">
              Create Organization
            </button>
          </form>
        </section>

        <section className="card">
          <h2>Submit Expense Claim</h2>
          <form onSubmit={handleCreateClaim} className="stack">
            <input
              type="text"
              placeholder="Claim title (e.g. Team workshop travel)"
              value={claimTitle}
              onChange={(e) => setClaimTitle(e.target.value)}
              required
            />
            <input
              type="number"
              step="0.01"
              placeholder="Amount"
              value={claimAmount}
              onChange={(e) => setClaimAmount(e.target.value)}
              required
            />
            <input
              type="text"
              placeholder="Idempotency key (optional; auto-generated if blank)"
              value={idempotencyKey}
              onChange={(e) => setIdempotencyKey(e.target.value)}
            />
            <button type="submit" className="btn-primary">
              Submit Claim
            </button>
          </form>
        </section>
      </div>

      <section className="card section-gap">
        <div className="section-header">
          <h2>Expense Claims History</h2>
          <div className="actions-row">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setStatusFilter("")}
            >
              All ({allOrgClaims.length})
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setStatusFilter("PENDING")}
            >
              Pending ({pendingCount})
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setStatusFilter("APPROVED")}
            >
              Approved ({approvedCount})
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setStatusFilter("REJECTED")}
            >
              Rejected ({rejectedCount})
            </button>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Title</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Submitted By</th>
              <th>Reviewed By</th>
              <th>Idempotency Key</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visibleClaims.length === 0 ? (
              <tr>
                <td colSpan="8" className="muted">
                  No expense claims found for this filter.
                </td>
              </tr>
            ) : (
              visibleClaims.map((claim) => (
                <tr key={claim.id}>
                  <td>{claim.id}</td>
                  <td>{claim.title}</td>
                  <td>{claim.amount}</td>
                  <td>{claim.status}</td>
                  <td>{claim.submitted_by_username || claim.submitted_by || "-"}</td>
                  <td>{claim.reviewed_by_username || claim.reviewed_by || "-"}</td>
                  <td>{claim.idempotency_key || "-"}</td>
                  <td>
                    {claim.status === "PENDING" ? (
                      <div className="actions-row">
                        <button
                          type="button"
                          className="btn-small"
                          onClick={() => handleClaimAction(claim.id, "approve")}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn-small btn-danger"
                          onClick={() => handleClaimAction(claim.id, "reject")}
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <div className="grid-2 section-gap">
        <section className="card">
          <h2>Add Subscription Plan</h2>
          {subError && <div className="error-banner">{subError}</div>}
          <form onSubmit={handleCreateSubscription} className="stack">
            <input
              type="text"
              placeholder="Vendor name (e.g. GitHub, Notion)"
              value={vendorName}
              onChange={(e) => setVendorName(e.target.value)}
              required
            />
            <input
              type="number"
              step="0.01"
              placeholder="Amount"
              value={subAmount}
              onChange={(e) => setSubAmount(e.target.value)}
              required
            />
            <select
              value={billingCycle}
              onChange={(e) => setBillingCycle(e.target.value)}
            >
              <option value="MONTHLY">MONTHLY</option>
              <option value="YEARLY">YEARLY</option>
            </select>
            <input
              type="date"
              value={nextBillingDate}
              onChange={(e) => setNextBillingDate(e.target.value)}
              required
            />
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={subActive}
                onChange={(e) => setSubActive(e.target.checked)}
              />
              Active subscription
            </label>
            <button type="submit" className="btn-primary">
              Add Subscription
            </button>
          </form>
        </section>

        <section className="card">
          <h2>Subscriptions History</h2>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Vendor</th>
                <th>Amount</th>
                <th>Cycle</th>
                <th>Next Billing</th>
                <th>Active</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.length === 0 ? (
                <tr>
                  <td colSpan="6" className="muted">
                    No subscriptions yet.
                  </td>
                </tr>
              ) : (
                subscriptions.map((sub) => (
                  <tr key={sub.id}>
                    <td>{sub.id}</td>
                    <td>{sub.vendor_name}</td>
                    <td>{sub.amount}</td>
                    <td>{sub.billing_cycle}</td>
                    <td>{sub.next_billing_date}</td>
                    <td>{sub.is_active ? "Yes" : "No"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}