# Broadband Residential Onboarding & Tracker Policy

## 1. Overview & Onboarding Stages
Every new residential broadband application follows a 5-stage onboarding track:

1. **Application Received (`application_received`)** — Expected duration: **24 hours** (1 day). System validates applicant details and queues the order for identity checks.
2. **Identity Review (`identity_review`)** — Expected duration: **48 hours** (2 days). Provider verifies identity and residential address.
   - **Required Document (`proof_of_address`):** Utility bill or bank statement dated within the last 3 months showing the applicant's full name and service address.
   - **Common Blocker (`ID_UNREADABLE`):** Uploaded ID or proof of address is blurry or cropped. Typical resolution: **24 hours** after a clearer image is uploaded.
3. **Approved (`approved`)** — Expected duration: **24 hours** (1 day). Order passes verification and is scheduled for engineering provisioning.
4. **Service Setup (`service_setup`)** — Expected duration: **72 hours** (3 days). Engineers configure the fibre line, test signal levels, and dispatch the Wi-Fi router.
   - **Common Blocker (`LINE_FAULT` / `CABLE_RUN_REQUIRED`):** External street cabinet inspection or fibre cable run is required before activation. Typical resolution: **48 hours**.
5. **Active (`active`)** — Terminal stage. Broadband service is live and ready to use.

## 2. Accepted Documents & File Rules
- Accepted formats for customer document uploads: **PDF, JPG, JPEG, PNG** (maximum **5 MB** per file).
- Proof of address must be dated within the last **3 months**. Screenshots without visible dates or issuing institution names are rejected.
- After a document is rejected, the customer action request is reopened so the customer can upload a valid replacement.

## 3. Delays, Escalations & Support Rules
- **Customer-owned delays:** Occur when a requested document or action passes its 72-hour due date (`CUSTOMER_ACTION_OVERDUE`). Activation ETAs cannot be promised until the requested item is received.
- **Provider-owned delays:** Occur when stage SLA is exceeded (`SLA_EXCEEDED`), an engineering blocker is active (`BLOCKER_ACTIVE`), or no activity has occurred for 3+ days (`NO_ACTIVITY`).
- **Compensation, Cancellations & Complaints:** Automated assistants cannot approve refunds, compensation, or cancellations. Customers requesting compensation, filing formal complaints, cancelling orders, or raising legal questions must be escalated to the support team.
