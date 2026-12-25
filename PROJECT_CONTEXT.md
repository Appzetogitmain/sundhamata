# SUNDHAMATA MOBILE — Project Context

> **Last Verified Against Codebase:** 2026-12-25  
> **Note:** This document strictly distinguishes between **verified repository implementation** and **target requirements defined in the official Scope of Work (SOW)**.

---

## 1. Project Overview

**Sundhamata Mobile** is a centralized retail customer-loyalty, sales-recording, inquiry/lead management, and promotional platform for a mobile retail store, currently built as a **MERN stack** monorepo (`backend/` + `frontend/`).

### Current Scope vs. Full SOW Scope
- **Currently implemented in this repository:**
  - Customer mobile-first web app (`/`) for OTP login, profile management (with photo & address auto-fill), purchase/invoice/warranty history, loyalty points ledger, welcome/store offers & QR coupons, product/service inquiries, legal pages, startup ad, and banners.
  - Store Admin web panel (`/admin`) for dashboard analytics, customer management, multi-item sales/bill recording (with GST, finance/EMI, coupon & loyalty redemption, bill/product-image upload, cancel/delete), QR coupon scanning, product catalog (learned from sales & editable), coupon/offer campaigns, lead/inquiry management, banners, startup advertisement, Terms & Privacy editor, loyalty program & manual adjustments, reports with Excel export, store/theme settings, and admin account management.
  - 10 additional Admin Sidebar workspace pages (`Repairing & Service`, `Refurbished Phones`, `Stock Inventory`, `Purchase`, `Vendors`, `Warranty & AMC`, `Helpdesk & Complaints`, `E-commerce`, `Notifications & Automation`, `AI Assistant`) currently exist as **placeholder UI ("Coming Soon")** routes with no backend APIs or database models yet.
- **Defined in the SOW but not yet present in this repository:**
  - Native Android Customer Mobile Application.
  - Native Android Billing & Business Management (POS) Application.
  - Full online e-commerce storefront (cart, wishlist, online checkout, delivery, online payments/COD, order tracking, returns/refunds, reviews).
  - Full inventory/stock management, purchase orders, suppliers/vendors, stock transfers/adjustments, low-stock alerts, barcode generation/scanning.
  - Full repair job card workflow (diagnosis, technician assignment, approval, parts/labour, repair billing, tracking).
  - Full accounting & GST filing suite (expenses, cash/bank, ledger, P&L, cash flow, day closing, receivables/payables).
  - Staff/HR management (multiple roles beyond `admin`/`manager`, attendance, leaves, targets, commissions).
  - CRM segmentation, automated WhatsApp/SMS campaigns, AI Business Assistant, automated backups/2FA.

---

## 2. Business Objectives

According to the SOW, the target ecosystem centralizes all online and offline mobile retail operations on one backend and database:
- Online & offline product sales and POS billing.
- Centralized product, variant, IMEI/serial, barcode, and stock inventory management.
- Purchase & supplier management feeding inventory automatically.
- Customer records, ledgers, payments, and outstanding tracking.
- Mobile repair enquiry to job-card, diagnosis, approval, billing, and tracking workflow.
- CRM, offers, coupons, loyalty programs, and marketing campaigns.
- Accounting, GST reporting, analytics, notifications, AI assistant, and staff RBAC.

---

## 3. Technology Stack

| Layer | Verified Technology | Key Libraries / Versions |
|---|---|---|
| **Backend API** | Node.js (>=20.19, ES Modules), Express 5 | `express@^5.2.1`, `mongoose@^9.10.2`, `zod@^4.6.5`, `jsonwebtoken@^9.0.3`, `bcryptjs@^3.0.3`, `helmet@^8.3.0`, `cors@^2.8.6`, `express-rate-limit@^8.7.0`, `pino@^10.3.1`, `pino-http@^11.0.0`, `exceljs@^4.4.0`, `firebase-admin@^14.5.0`, `dotenv@^18.0.3` |
| **Database** | MongoDB + Mongoose 9 | GridFS buckets used for binary files (`productImages`, `customerPhotos`, `inquiryPhotos`, `banners`, `adPosters`, bills) |
| **Testing / Tooling (Backend)** | Vitest 5, Supertest 7, mongodb-memory-server 11 | 30+ test files in `backend/tests/`, ESLint 10 |
| **Frontend (Customer + Admin)** | React 19, Vite 8 (Single SPA) | `react@^19.2.8`, `react-router-dom@^7.18.4`, `tailwindcss@^4.3.3` (`@tailwindcss/vite`), `framer-motion@^13.4.2`, `lucide-react@^1.48.0`, `firebase@^12.19.0`, `qrcode@^1.5.4`, `jsqr@^1.4.0` |
| **Deployment** | Render (API) & Vercel (Frontend) | `render.yaml` for backend, `frontend/vercel.json` for SPA rewrites & caching headers |

---

## 4. Complete Folder Structure

```text
sundhamata/
├── ADMIN_SIDEBAR_ADDITIONS.txt    # Notes on sidebar order (23 items) & removed items
├── README.md                      # Quick-start and Render/Vercel deploy guide
├── render.yaml                    # Render Blueprint for backend API
├── docs/
│   └── API.md                     # API reference, business rules, local setup
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── vitest.config.js
│   ├── eslint.config.js
│   ├── scripts/
│   │   └── dev-replset.js         # Local MongoDB replica set helper for transactions
│   ├── src/
│   │   ├── server.js              # Bootstraps DB, checks tx support, runs migrations, starts HTTP
│   │   ├── app.js                 # Express app, Helmet, CORS allow-list, pinoHttp, JSON (100kb), routes
│   │   ├── config/                # db.js, env.js, logger.js, migrations.js, permissions.js
│   │   ├── controllers/           # admin, adminAuth, customer, customerAuth
│   │   ├── middleware/            # auth.js, errorHandler.js, rateLimiters.js, uploads.js, validate.js
│   │   ├── models/                # 15 Mongoose models (see Section 7)
│   │   ├── routes/                # index.js, auth.routes.js, customer.routes.js, admin.routes.js
│   │   ├── seed/                  # seed.js (dev data; refuses to run in production)
│   │   ├── services/              # 25+ business logic services + sms/ (index.js, msg91.provider.js)
│   │   ├── utils/                 # ApiError, apiResponse, dates, fileType, loyalty, mobile, query, serializers, transaction
│   │   └── validators/            # 12 Zod validation modules
│   └── tests/                     # 30+ integration/unit tests + setup/globalSetup.js
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vercel.json
    ├── vite.config.js
    ├── public/                    # Static assets (incl. firebase-messaging-sw.js)
    └── src/
        ├── App.jsx                # Root providers (AuthProvider, AdminAuthProvider, ToastProvider) & router
        ├── main.jsx
        ├── index.css / App.css
        ├── config/firebase.js     # Firebase Web config & VAPID key for push notifications
        ├── data/loyaltyData.js
        ├── components/            # Shared: CustomerAvatar, PhotoEditor, ThemeManager
        ├── services/              # 21 service modules + api/ (adapters, apiClient, session)
        ├── utils/                 # billFile, coupons, customerProfile, finance, formatters, photo, purchaseDates, purchaseItems, safeArea, theme
        └── modules/
            ├── user/              # Customer mobile-first web app (/)
            │   ├── components/    # 23 reusable UI components
            │   ├── context/AuthContext.jsx
            │   ├── hooks/useStoreInfo.js
            │   ├── layouts/UserLayout.jsx
            │   ├── legal/         # legalContent.js, LegalText.jsx
            │   ├── pages/         # Login, Home, PurchaseHistory, PurchaseDetail, Loyalty, Profile, EditProfile, Coupons, Inquiry, LegalPages
            │   └── routes/userRoutes.jsx
            └── admin/             # Store Admin Web Panel (/admin)
                ├── components/    # 17 components + 7 custom chart components
                ├── config/extraModules.js   # Definitions for 10 placeholder modules
                ├── context/       # AdminAuthContext.jsx, ToastContext.jsx
                ├── layouts/AdminLayout.jsx
                ├── pages/         # 20 implemented pages + ModuleWorkspacePage.jsx (placeholder)
                └── routes/adminRoutes.jsx
```

---

## 5. Application-wise Architecture

### 5.1 Customer App (`frontend/src/modules/user/`)
- **Type:** Mobile-first web SPA served under `/` (not a native Android app).
- **Auth State:** `AuthContext.jsx` + `customerSession` in `frontend/src/services/api/session.js`.
- **API Client:** `customerApi` (`frontend/src/services/api/apiClient.js`), attaches `Authorization: Bearer <token>`, clears session on `401`.
- **Public Routes:** `/login`, `/terms`, `/privacy`.
- **Protected Routes:** `/home`, `/purchases`, `/purchases/:id`, `/loyalty`, `/profile`, `/profile/edit`, `/coupons`, `/inquiry`.
- **Key Features:** OTP sign-in/register, welcome voucher & store offer scratch/claim (QR + code), purchase history with invoice/warranty/bill viewer, loyalty balance & ledger, profile editing with photo upload + pincode/GPS address auto-fill, 3-category inquiry submission (`mobile`, `accessories`, `service` with optional photo), startup ad popup, banner carousel, push notification token registration.

### 5.2 Super Admin Web Panel (`frontend/src/modules/admin/`)
- **Type:** Web SPA served under `/admin`.
- **Auth State:** `AdminAuthContext.jsx` + `adminSession` in `frontend/src/services/api/session.js`.
- **API Client:** `adminApi`, attaches admin JWT.
- **Implemented Pages (20):**
  - `AdminLoginPage`, `DashboardPage`, `CustomersListPage`, `AddCustomerPage`, `CustomerDetailPage`, `PurchasesListPage`, `RecordPurchasePage`, `PurchaseDetailPage`, `ProductsPage`, `OffersPage`, `ScanCouponPage`, `LeadsPage`, `BannersPage`, `AdvertisementPage`, `LegalContentPage`, `LoyaltyAdminPage`, `ReportsPage`, `SettingsPage`, `AccountPage`.
- **Placeholder Workspace Pages (10, via `ModuleWorkspacePage.jsx` + `extraModules.js`):**
  - `/admin/services` (Repairing & Service)
  - `/admin/refurbished` (Refurbished Phones)
  - `/admin/inventory` (Stock Inventory)
  - `/admin/purchase-orders` (Purchase)
  - `/admin/vendors` (Vendors)
  - `/admin/warranty` (Warranty & AMC)
  - `/admin/helpdesk` (Helpdesk & Complaints)
  - `/admin/ecommerce` (E-commerce)
  - `/admin/automations` (Notifications & Automation)
  - `/admin/ai-assistant` (AI Assistant)
  - All 10 render static KPI cards (`0` / `₹0` / `—`), a "Coming Soon" badge, and planned capability bullets with no backend API calls.

### 5.3 Billing & Business Management App (SOW Component)
- **Repository Status:** Not implemented as a separate Android application.
- **Overlap:** Basic retail sales/bill recording (multi-item bills, GST-inclusive breakdown, discounts, coupon/loyalty redemption, consumer finance/EMI details, bill file upload, cancel/delete) exists inside the **Admin Web Panel** (`/admin/purchases/new`).

---

## 6. Backend Architecture (`backend/src/`)

- **Entry Point:** `server.js` connects to MongoDB, enforces transaction support in production, runs idempotent `runMigrations()`, ensures default `StoreSettings`, and starts Express.
- **App Pipeline (`app.js`):** `helmet()` → explicit CORS allow-list (`CUSTOMER_FRONTEND_URL`, `ADMIN_FRONTEND_URL`) → `pino-http` structured logging → `express.json({ limit: '100kb' })` → `/api` rate limiter → `/api/v1` router → `notFoundHandler` → `errorHandler`.
- **Atomicity (`utils/transaction.js`):** `runAtomic()` uses MongoDB multi-document transactions on replica sets / Atlas (required in production) and falls back to compensating rollbacks in local dev on standalone MongoDB.
- **Migrations (`config/migrations.js`):** Drops legacy single-field unique `invoiceNumber` index to support multi-item bills, backfills `verifiedAt` blue-tick status, and backfills sequential `leadNumber` (`SM-001`…).
- **Validation:** Strict Zod schemas in `backend/src/validators/*` enforced via `middleware/validate.js`.
- **Uploads:** Raw binary body upload middleware (`rawBillUpload`, `rawImageUpload`) with magic-byte file type detection (`utils/fileType.js`) stored in MongoDB GridFS.

---

## 7. Database Models & Relationships (`backend/src/models/`)

1. **`Admin`** — Admin/manager accounts (`name`, `email`, `mobile`, `passwordHash` [select: false], `role` [`admin`|`manager`], `isActive`, `lastLoginAt`, `passwordChangedAt`).
2. **`Customer`** — Customer profiles (`customerCode` unique `CUS00012`, `name`, `mobile` unique E.164 `+91...`, `interest`, `budget`, `email`, `address`, `city`, `pincode`, `dob`, `isMarried`, `anniversaryDate`, `gender`, `verifiedAt`, `photo` [GridFS], `welcomeOffer`, `loyaltyPoints` [cached int, source of truth is `LoyaltyTransaction`], `fcmTokens.{web,app}`, `isActive`, `mobileVerifiedAt`, `registrationSource` [`self`|`admin`|`seed`], `createdBy` → `Admin`).
3. **`Purchase`** — Sales bill lines (`customerId` → `Customer`, `invoiceNumber`, `order.{id,lineNo,lineCount}` for multi-product bills, `category` [`phones`|`accessories`|`service`], `product.{name,brand,model,variant,color,hsn,imei,serialNumber,quantity}`, `purchaseDate`, `payment.{method,status,finance}`, `pricing.{purchaseAmount,discount,couponDiscount,loyaltyDiscount,finalAmount,taxRatePercent,taxAmount,baseAmount}` [GST-inclusive snapshot], `loyalty.{pointsEarned,pointsRedeemed,rupeeValuePerPoint,pointsRefunded,pointsPerHundredRupees,pointsReversed,reversalShortfall}`, `warranty.{months,type,validUntil,coverage}`, `productImage` [GridFS], `coupon.{couponId,code}`, `bill` [GridFS], `status` [`Purchased`|`Cancelled`], `cancelReason`, `cancelledAt`, `cancelledBy`, `createdBy` → `Admin`).
4. **`Product`** — Counter product catalog learned automatically from purchases or added manually (`name`, `nameKey` unique, `category`, `brand`, `model`, `hsn`, `variants[]`, `colors[]`, `lastPrice`, `warrantyMonths`, `timesSold`, `lastSoldAt`, `source` [`purchase`|`admin`]). *Note: Does NOT track stock quantities, SKU, barcodes, or IMEI inventory.*
5. **`Inquiry`** — Customer leads/enquiries (`customerId` → `Customer`, `category` [`mobile`|`accessories`|`service`], `budget`, `message`, `mobile.{brand,ramRom,features}`, `accessories.{type,item,brandPreference,device,quantity}`, `service.{device,brandModel,problem,details,preference}`, `photo` [GridFS], `leadNumber` unique sequential `SM-001`, `status` [`new`|`contacted`|`closed`], `adminNote`, `updatedBy` → `Admin`).
6. **`Coupon`** — Personal issued coupons (`code` unique `SM-XXXX-XXXX`, `campaignCode`, `title`, `customerId` → `Customer`, `kind` [`welcome`|`welcome_glass`|`welcome_accessories`|`offer`], `offerId` → `Offer`, `discount.{type,value,maxAmount,itemName}`, `appliesTo[]`, `onceKey`, `minBillAmount`, `expiresAt`, `status` [`active`|`redeemed`], `redeemedAt`, `purchaseId` → `Purchase`, `redeemedBy` → `Admin`, `counterSale.{amount,discount}`).
7. **`Offer`** — Coupon campaigns created by admins (`code` unique uppercase, `title`, `description`, `discount`, `appliesTo[]`, `minBillAmount`, `audience` [`all`|`first_purchase`|`new_app_users`|`profile_complete`], `startsAt`, `endsAt`, `validityDays`, `usesPerCustomer`, `totalUses`, `redeemedCount`, `isActive`, `showInApp`, `createdBy`, `updatedBy`).
8. **`LoyaltyTransaction`** — Append-only immutable ledger (`customerId` → `Customer`, `type` [`earned`|`redeemed`|`adjustment`|`expired`], `source` [`purchase`|`redemption`|`admin_adjustment`|`purchase_cancellation`|`redemption_refund`|`expiry`], `points` signed non-zero int, `title`, `description`, `reason`, `purchaseId` → `Purchase`, `balanceAfter`, `createdBy`). Unique index on `{ purchaseId, source }` guards against double-reward/reversal.
9. **`StoreSettings`** — Singleton (`key: 'store'`), store identity/contact/GSTIN, `loyalty` rules (`pointsPerHundredRupees`, `rupeeValuePerPoint`, `minRedeemPoints`, `expiryMonths`), `tax.gstRatePercent`, `offers.welcomeVouchers`, `theme.{customer,admin}`.
10. **`Banner`** — Home screen promotional banners (`placement` [`top`|`middle`], `title`, `link`, `active`, `sortOrder`, `startsAt`, `endsAt`, `image` [GridFS]).
11. **`StartupAd`** — Singleton (`key: 'startup'`) full-screen opening ad (`enabled`, `skipAfterSeconds`, `autoCloseSeconds`, `poster` [GridFS]).
12. **`LegalDocument`** — Editable `/terms` and `/privacy` text (`key` [`terms`|`privacy`], `content`).
13. **`OtpChallenge`** — Active OTP state persisted in MongoDB (`mobile` unique, `purpose` [`login`|`register`], `codeHash` [HMAC], `expiresAt`, `attempts`, `lastSentAt`, `windowStartedAt`, `sendCount`, `registration`, `purgeAt` TTL).
14. **`Counter`** — Atomic integer sequences (`_id`, `seq`) for `customerCode` and `leadNumber`.

*(Note: `backend/src/models/index.js` re-exports all models.)*

---

## 8. Important API Routes (`/api/v1`)

### Public & System
- `GET /health` — DB connectivity check.
- `GET /store` — Public store contact info, loyalty rules, theme.
- `GET /startup-ad` & `GET /startup-ad/posters/:key`
- `GET /banners` & `GET /banners/images/:key`
- `GET /legal/:key` (`terms` | `privacy`)
- `GET /product-images/:key`, `/customer-photos/:key`, `/inquiry-photos/:key` — Unguessable 32-hex key GridFS streams.

### Authentication (`/auth`)
- `POST /auth/customer/check`
- `POST /auth/customer/send-otp`
- `POST /auth/customer/resend-otp`
- `POST /auth/customer/register`
- `POST /auth/customer/verify-otp`
- `POST /auth/admin/login` *(Note: rate limiter currently commented out in `auth.routes.js`)*
- `POST /auth/admin/logout`

### Customer (`/customer`, `requireCustomerAuth`)
- Profile: `GET /me`, `PATCH /me`, `POST /me/photo`, `DELETE /me/photo`, `POST /me/fcm-tokens`, `DELETE /me/fcm-tokens`.
- Purchases: `GET /purchases`, `GET /purchases/:id`, `GET /purchases/:id/bill`.
- Loyalty: `GET /loyalty`, `GET /loyalty/summary`, `GET /loyalty/transactions`, `GET /loyalty/transactions/:id`.
- Offers & Coupons: `GET /offers/welcome`, `POST /offers/welcome/:key/claim`, `GET /offers`, `POST /offers/:id/claim`, `GET /coupons`.
- Address Lookup: `GET /address/pincode/:pincode`, `GET /address/reverse?lat=&lng=`.
- Inquiries: `GET /inquiries`, `POST /inquiries`, `POST /inquiries/:id/photo`.

### Admin (`/admin`, `requireAdminAuth` + `requirePermission`)
- Account: `GET /me`, `PATCH /me`, `POST /me/password`.
- Dashboard & Reports: `GET /dashboard`, `GET /activity`, `GET /reports/summary`, `GET /reports/export` (ExcelJS workbook).
- Customers: `GET/POST /customers`, `GET/PATCH /customers/:id`, `POST/DELETE /customers/:id/photo`, `GET /customers/:id/purchases`, `GET /customers/:id/loyalty`, `GET /customers/:id/coupons`.
- Products: `GET/POST /products`, `PATCH/DELETE /products/:id`.
- Coupons & Offers: `GET /coupons/:code`, `POST /coupons/:code/redeem`, `POST /coupons/by-id/:id/undo-redeem`, `GET/POST /offers`, `PATCH/DELETE /offers/:id`.
- Purchases/Sales: `GET/POST /purchases`, `GET/PATCH/DELETE /purchases/:id`, `GET/POST/DELETE /purchases/:id/bill`, `POST/DELETE /purchases/:id/image`, `POST /purchases/:id/cancel`.
- Loyalty: `GET /loyalty/transactions`, `GET /loyalty/summary`, `POST /loyalty/adjust`.
- Inquiries/Leads: `GET /inquiries`, `PATCH/DELETE /inquiries/:id`.
- Content: `GET/PATCH /startup-ad`, `POST/DELETE /startup-ad/poster`, `GET/POST /banners`, `POST /banners/reorder`, `PATCH/DELETE /banners/:id`, `POST/DELETE /banners/:id/image`, `GET /legal`, `PATCH /legal/:key`.
- Settings: `GET/PATCH /settings`.

---

## 9. Authentication & Authorization Flow

- **Customer Auth:** Mobile E.164 (`+91...`) → OTP stored as HMAC hash in MongoDB `OtpChallenge` → rate-limited (`otpSend`, `otpVerify`, `customerCheck`) → verifies code → issues JWT with `CUSTOMER` audience (`JWT_EXPIRES_IN`, default `7d`). Middleware reloads `Customer` on every request so deactivation is immediate.
- **Admin Auth:** Email/mobile + bcrypt password → issues JWT with `ADMIN` audience (`ADMIN_JWT_EXPIRES_IN`, default `12h`). Middleware reloads `Admin` and rejects tokens issued before `passwordChangedAt`.
- **RBAC (`config/permissions.js`):** Central `PERMISSIONS` enum (`dashboard:read`, `reports:read`, `customers:read/write`, `purchases:read/write/cancel/delete`, `loyalty:read/adjust`, `settings:read/write`). Currently only two roles exist (`admin`, `manager`) and **both hold identical full permissions**.
- **OTP Providers (`services/sms/`):** `console` (dev only; throws 503 in prod), `mock` (fixed code, demos only), `msg91` (real SMS via MSG91 SendOTP API).

---

## 10. Major Business Workflows (Implemented vs. SOW)

| Workflow | Status | Details |
|---|---|---|
| **Offline Sales (Admin) → Loyalty → History** | **Implemented** | Admin records multi-item bill (`POST /purchases`) → server calculates GST-inclusive tax, discounts, coupon & loyalty redemption → creates `Purchase` lines → updates `Product` catalog metadata → credits/debits `LoyaltyTransaction` & `Customer.loyaltyPoints` atomically → visible in Customer App `/purchases` & `/loyalty`. Cancel reverses earned/refunds redeemed points. |
| **Customer Inquiry / Service Request → Admin Leads** | **Implemented** | Customer submits `mobile` / `accessories` / `service` inquiry (with optional photo) → gets sequential `SM-xxx` lead number → appears in Admin `/admin/leads` (`new` → `contacted` → `closed`). *Does not yet create repair job cards, estimates, or customer-facing repair tracking.* |
| **Offers & QR Coupon Redemption** | **Implemented** | Admin creates `Offer` campaigns → Customer claims in app (gets personal `SM-XXXX-XXXX` QR) → Staff scans via `/admin/scan` (`POST /coupons/:code/redeem`) or applies on bill (`POST /purchases`) → undo available within 24h for counter scans. |
| **Purchase (Supplier) → Inventory** | **Not Implemented** | No supplier/vendor model, no purchase invoice model, no stock quantities or stock movements. |
| **Online Sales (E-Commerce)** | **Not Implemented** | No cart, wishlist, checkout, online order, or payment gateway. |
| **Full Repair Workflow** | **Not Implemented** | Only initial enquiry exists; no job card, technician, diagnosis, approval, parts/labour, repair billing, or tracking. |
| **CRM & Marketing Campaigns** | **Not Implemented** | No segmentation, follow-up scheduler, WhatsApp/SMS campaign sender. |
| **Accounting & GST Filing** | **Not Implemented** | Only per-bill GST-inclusive tax breakdown and Excel sales/customer export exist; no expenses, ledger, P&L, cash flow, payables/receivables, or HSN summary filing. |

---

## 11. Third-Party Integrations

| Service | Purpose | File(s) | Status |
|---|---|---|---|
| **MSG91** | SMS OTP delivery (`SMS_PROVIDER=msg91`) | `backend/src/services/sms/msg91.provider.js` | Implemented in code; requires `MSG91_AUTH_KEY` & `MSG91_OTP_TEMPLATE_ID` (runtime not verified). |
| **Firebase Cloud Messaging (FCM)** | Web & app push notifications | `backend/src/services/push.service.js`, `frontend/src/config/firebase.js` | Implemented in code; requires `FIREBASE_SERVICE_ACCOUNT_PATH` JSON key on server (empty = disabled). |
| **India Post Pincode API** | Customer profile pincode → city/state/areas | `backend/src/services/address.service.js` | Keyless public API with 24h in-memory cache. |
| **OpenStreetMap Nominatim** | Reverse geocoding GPS → address | `backend/src/services/address.service.js` | Keyless public API with 1 req/sec throttle & 24h cache. |
| **ExcelJS** | Styled Excel report exports | `backend/src/services/reportExport.service.js` | Local library (uncommitted working tree change). |
| **Payment Gateway / WhatsApp / AI LLM** | Online payments, campaigns, AI assistant | None | Not implemented. |

---

## 12. Known Limitations, Technical Debt & Unverified Items

1. **Working Tree State:** Several files are currently modified/untracked (`backend/src/services/reportExport.service.js`, `admin.controller.js`, `admin.routes.js`, `analytics.service.js`, `dates.js`, `ADMIN_SIDEBAR_ADDITIONS.txt`, `AdminSidebar.jsx`, charts, `extraModules.js`, `DashboardPage.jsx`, `ReportsPage.jsx`, `adminDashboardService.js`).
2. **Admin Login Rate Limiting Disabled:** In `backend/src/routes/auth.routes.js`, `limiters.adminLogin` is temporarily commented out on `POST /auth/admin/login`.
3. **Uniform Admin/Manager Permissions:** `backend/src/config/permissions.js` grants identical full permissions to both `admin` and `manager`. No `cashier`, `sales`, or `technician` roles exist.
4. **No Inventory / Stock Quantity Tracking:** `Product` is a catalog/suggestion list, not a stock ledger. No IMEI availability tracking, stock-in/out, low-stock alerts, or stock deduction on sales.
5. **No Automated Backup / 2FA / Audit Log Collection:** Not implemented in the backend (relying on MongoDB Atlas/host if configured).
6. **SMS/Push Runtime Not Verified:** External credentials (`MSG91_*`, `FIREBASE_SERVICE_ACCOUNT_PATH`) and live MongoDB/deployment environments were not tested during this context inspection.
7. **Build/Test Execution:** `npm test` / `npm run build` were not executed as part of this read-only context-gathering pass.
