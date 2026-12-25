# Complete School Management & Result Publication Portal

For the current code layout, refactoring boundaries and isolated test commands,
see [Architecture](docs/ARCHITECTURE.md).

A production-grade, multi-portal School Management and Result Publication System designed for modern educational institutions. Engineered with Node.js/Express, Firebase Cloud Firestore, React (Vite), and Tailwind CSS.

---

## 1. Project Owner & Primary Super Admin

- **Designated Primary Owner / Super Admin Email:** `akashpandey00866@gmail.com`
- **Access Level:** Universal access across all 4 portals (Admin, Teacher, Student, and Result Publication) from a single authenticated login.
- **Role Enforcement:** Server-side verified via Firebase Custom Claims (`{ role: 'super_admin', isOwner: true }`) and Firestore user records.
- **Portal Switcher:** Dedicated top-navigation switcher allowing the primary owner to preview and manage the application as an Administrator, Teacher, or Student without re-authenticating.

---

## 2. Portals Architecture

```
                                  ┌─────────────────────────────┐
                                  │   Firebase Auth / JWT RBAC  │
                                  └──────────────┬──────────────┘
                                                 │
          ┌──────────────────────────────────────┼──────────────────────────────────────┐
          ▼                                      ▼                                      ▼
┌───────────────────────────┐          ┌───────────────────────────┐          ┌───────────────────────────┐
│       Admin Portal        │          │      Teacher Portal       │          │      Student Portal       │
│ - Live Dashboard Metrics  │          │ - Assigned Classes/Secs   │          │ - Secure Enrollment Login │
│ - Student Management      │          │ - Periodic ST1, ST2, ST3  │          │ - Published Result Viewer │
│ - Teacher Faculty Mgmt    │          │ - Final & Practical Marks │          │ - Official PDF Marksheet  │
│ - Classes & Sections      │          │ - Real-time Calculation   │          │ - Browser Print System    │
│ - Subjects & Examinations │          │ - Submit Results to Admin │          │ - Historical Transcripts  │
│ - Result Publication Hub  │          │ - Correction Feedback     │          └───────────────────────────┘
│ - Promotion Approvals     │          │ - Promotion Requests      │
│ - Users & Roles RBAC      │          └───────────────────────────┘
│ - School Profile Settings │
│ - Immutable Audit Logs    │
└─────────────┬─────────────┘
              │ Includes
              ▼
┌───────────────────────────┐
│ Result Publication Portal │
│ - Submitted Review Queue  │
│ - Result Verification     │
│ - Mandatory Rejection Log │
│ - One-Click Publication   │
│ - Historical Publish Log  │
└───────────────────────────┘
```

---

## 3. Technology Stack

- **Frontend:**
  - React 18 with Vite
  - Tailwind CSS + Lucide React icons
  - React Router DOM v7
  - Axios for authenticated API interaction
  - Recharts for academic analytics
  - jsPDF + jspdf-autotable for client-side printable marksheet generation
- **Backend:**
  - Node.js & Express.js REST API
  - Firebase Admin SDK (Cloud Firestore & Auth)
  - Zero-setup file-persisted local Firestore emulation for zero-dependency local testing
  - Server-side RBAC middleware and Zod request validation
  - Helmet security headers and rate limiting
  - Centralized error handling and audit logger
- **Database:**
  - Cloud Firestore / Firebase Firestore Spark (Free Tier)
- **Authentication:**
  - Firebase Authentication with Email & Password and Enrollment Number support
  - Custom Claims for role authorization

---

## 4. Result Calculation Engine Rules

- **Internal Assessment (ST1, ST2, ST3):**
  - Evaluates Periodic Test scores (out of 20) with configurable policies (Best 2 of 3, Average, or Weighted).
- **Annual Final & Practical Evaluation:**
  - Theory component evaluated out of subject `maxTheoryMarks` (e.g. 80).
  - Practical component evaluated out of subject `maxPracticalMarks` (e.g. 20).
- **Subject-level Pass Criteria:**
  - Student must attain `>= passingMarks` (default 33%).
  - Failing any compulsory subject immediately marks the overall result as `FAIL`.
- **Grade Scale (CBSE Standard):**
  - `91 - 100%`: **A1**
  - `81 - 90%`: **A2**
  - `71 - 80%`: **B1**
  - `61 - 70%`: **B2**
  - `51 - 60%`: **C1**
  - `41 - 50%`: **C2**
  - `33 - 40%`: **D**
  - `< 33%`: **E (Needs Improvement / Fail)**
- **Class Rank:**
  - Automatically assigned to passed students within the same class cohort, ranked descending by percentage and total marks with tie resolution.

---

## 5. Result Publication Workflow

```
[Teacher Enters Marks] ──► [Auto-Calculate Draft] ──► [Submit to Admin]
                                                              │
                    ┌─────────────────────────────────────────┴─────────────────────────────────────────┐
                    ▼                                                                                   ▼
             [Admin Reject]                                                                      [Admin Verify]
                    │                                                                                   │
            (Mandatory Reason)                                                                          ▼
                    │                                                                             [Admin Publish]
                    ▼                                                                                   │
          [Teacher Corrects Marks]                                                                      ▼
                    │                                                                           [Visible to Students]
                    └────────────────► [Resubmit to Admin]                                      [Download PDF Marksheet]
```

---

## 6. Quick Start & Local Development

### Prerequisites
- Node.js v18+ (tested on Node v24)
- npm v9+

### 1. Backend Setup
```bash
cd backend
npm install

# Optional: seed the LOCAL JSON lab store only (tests). Never writes to MongoDB.
# npm run seed

# Run automated test suites
npm test

# Start the backend server (runs on http://localhost:5000)
npm start
```

### 2. Frontend Setup
```bash
cd frontend
npm install

# Start the frontend dev server (runs on http://localhost:5173)
npm run dev

# Or build for production
npm run build
```

---

## 7. Accounts, Data Source & Password Recovery

The backend reads real records from the MongoDB database configured by `MONGODB_URI` and `MONGODB_DB_NAME` in `backend/.env`. The current development configuration points at the existing `schoolportal_staging` database; the users, students, teachers, fees, receipts, transactions and audit logs shown in the UI are the documents stored there.

- There are no seeded demo credentials in this mode. Sign in with an existing account from the `users` collection.
- If MongoDB is configured but unreachable, data APIs return `503 MONGODB_UNAVAILABLE`. The application never substitutes the local JSON sample store while `MONGODB_URI` is set.
- `npm run seed` only writes to the local JSON lab store (`backend/data/firestore_local.json`) used by tests; it does not modify the configured MongoDB database.

### Reset a password from the website

1. Open the login page and choose **Forgot password**.
2. Enter the account's registered email address.
3. The backend finds that existing user in MongoDB, creates a random single-use token, stores only its SHA-256 hash with a one-hour expiry, and sends a reset link through the configured email provider.
4. Open the link, enter and confirm the new password. Only `passwordHash` and the update timestamp change; the user id, email, name, role, portal access, status and linked academic records are preserved.
5. Used or expired tokens are rejected, and requesting another link invalidates older unused tokens for that email.

Email delivery requires either `RESEND_API_KEY` + `EMAIL_FROM` or `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS`. When no provider is configured, the API never claims an email was sent. In non-production it shows the secure reset link directly on the page (clearly labelled as a development preview); in production the request fails with a configuration error.

An optional server-side recovery command remains available for administrators who have lost access to both email and the browser flow:

```powershell
cd E:\schoolportal\backend
npm run admin:set-password
```

It writes to the same store the login endpoint reads and never prints the password or hash. `npm run admin:check-password` shows the account, store, bcrypt rounds and last update time.

---

## 8. Firebase Cloud Firestore Configuration (Production)

The backend runs in **zero-setup mode** by default with file-persisted Firestore emulation so that you can run and test everything locally immediately without creating a Firebase account beforehand.

When you are ready to connect your live Firebase project:
1. Go to [Firebase Console](https://console.firebase.google.com/) and create a new project on the **Spark (Free) plan**.
2. Enable **Authentication** (Email/Password provider).
3. Enable **Cloud Firestore** in Production mode.
4. Go to **Project Settings > Service Accounts**, click **Generate new private key**, and download the JSON.
5. In `backend/.env`, set:
   ```env
   FIREBASE_PROJECT_ID=your-project-id
   FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxx@your-project-id.iam.gserviceaccount.com
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   ```
6. In `frontend/.env`, set:
   ```env
   VITE_FIREBASE_API_KEY=your-api-key
   VITE_FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your-project-id
   ```

Deploy Firestore Security Rules:
```bash
firebase deploy --only firestore:rules,firestore:indexes
```

---

## 9. Free-Tier Deployment Guide

### Frontend Deployment (Vercel)
1. Push your repository to GitHub.
2. Sign in to [Vercel](https://vercel.com) (Free Tier).
3. Click **Add New Project** and select your repository.
4. Set **Root Directory** to `frontend`.
5. Set Environment Variable:
   - `VITE_API_BASE_URL`: URL of your deployed backend (e.g. `https://your-backend.onrender.com/api`).
6. Click **Deploy**.

### Backend Deployment (Render Free Tier)
1. Sign in to [Render](https://render.com) (Free Web Service).
2. Create a **New Web Service** connected to your repository.
3. Configure:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `node src/server.js`
4. Set Environment Variables:
   - `PORT`: `5000`
   - `NODE_ENV`: `production`
   - `OWNER_EMAIL`: `akashpandey00866@gmail.com`
   - `JWT_SECRET`: (A strong random secret string)
   - `CORS_ORIGIN`: Your frontend Vercel URL
   - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (from your Firebase Service Account)
5. Deploy Web Service.

### Free Tier Limitations & Quotas
- **Firebase Spark Plan:** 50,000 document reads/day, 20,000 document writes/day, 1 GiB stored data. Suitable for schools with up to thousands of students without incurring any costs.
- **Render Free Tier:** Web services spin down after 15 minutes of inactivity; first request after idle takes ~30 seconds to wake up.
- **Vercel Hobby Plan:** 100 GB bandwidth/month, unlimited static deployments.

---

## 10. REST API Specification

### Authentication
- `POST /api/auth/setup-owner`: First-time setup for `akashpandey00866@gmail.com`.
- `POST /api/auth/login`: Universal authentication with Email or Enrollment Number + Password.
- `POST /api/auth/logout`: Invalidate session and audit log sign out.
- `GET /api/auth/me`: Get current authenticated user profile, linked student/teacher info, and portal scopes.

### Students
- `GET /api/students`: Filter by class, section, session, status, or search query.
- `GET /api/students/:id`: Detailed student profile with enrollment history.
- `POST /api/students`: Admit student (creates student record and portal user account).
- `PATCH /api/students/:id`: Update student information.
- `DELETE /api/students/:id`: Soft delete / deactivate student record.

### Teachers & Assignments
- `GET /api/teachers`: List faculty members.
- `GET /api/teachers/:id`: View teacher profile.
- `GET /api/teachers/my-assignments`: Returns classes, sections, and subjects assigned to authenticated teacher.
- `POST /api/teachers`: Create faculty member and generate login credentials.
- `PATCH /api/teachers/:id`: Update profile or modify class assignments.
- `DELETE /api/teachers/:id`: Deactivate faculty account.

### Classes & Sections
- `GET /api/classes`: List all classes with nested section objects and assigned class teachers.
- `POST /api/classes`: Create class cohort.
- `PATCH /api/classes/:id`: Update class parameters.
- `DELETE /api/classes/:id`: Deactivate class.
- `POST /api/classes/:id/sections`: Add section to class.
- `PATCH /api/classes/:id/sections/:sectionId`: Update section or class teacher.

### Subjects
- `GET /api/subjects`: List subjects (filter by classId).
- `POST /api/subjects`: Create subject with theory/practical max marks and passing marks.
- `PATCH /api/subjects/:id`: Update subject scoring parameters.
- `DELETE /api/subjects/:id`: Deactivate subject.

### Examinations
- `GET /api/examinations`: List periodic and final assessment terms.
- `POST /api/examinations`: Create examination term.

### Marks Entry
- `GET /api/marks`: Fetch entered marks for a class, section, subject, and exam.
- `POST /api/marks/bulk`: Bulk save student marks sheet with max marks validation and absent tracking.

### Results & Publication
- `GET /api/results`: List results with role-based scoping (students strictly see published records).
- `GET /api/results/:id`: Full marks breakdown, grand totals, grade, rank, and history.
- `POST /api/results/calculate`: Run calculation engine across cohort.
- `POST /api/results/save-draft`: Save calculated results as draft.
- `POST /api/results/submit`: Teacher submits class results to administration.
- `POST /api/results/verify`: Admin verifies submitted results.
- `POST /api/results/reject`: Admin rejects results with mandatory feedback reason.
- `POST /api/results/publish`: Admin publishes verified results to Student Portal.
- `GET /api/results/:id/history`: Audit trail of state transitions.

### Student Promotions
- `GET /api/promotions`: List promotion proposals.
- `POST /api/promotions`: Teacher proposes cohort of students for promotion.
- `POST /api/promotions/:id/approve`: Admin approves and promotes students to new class and session.
- `POST /api/promotions/:id/reject`: Admin rejects promotion request with reason.

### Administrative Oversight
- `GET /api/dashboard/stats`: Dynamic live metrics calculated directly from database records.
- `GET /api/users`: Manage user accounts and security roles.
- `PATCH /api/users/:id/role`: Change role.
- `PATCH /api/users/:id/status`: Toggle active status.
- `GET /api/settings`: Fetch school branding and marksheet configuration.
- `PUT /api/settings`: Update school profile, affiliation, and principal signatures.
- `GET /api/audit-logs`: Query chronological audit trail.

---

## 11. Security & Compliance Checklist

- [x] Primary Owner identity verified on backend against `akashpandey00866@gmail.com`.
- [x] Super Admin universal access across all 4 portals with single sign-on.
- [x] Public users prevented from self-registering as Admin or Super Admin.
- [x] Strict student isolation: Students can never view unpublished results or records belonging to other students.
- [x] Teacher scoping: Teachers restricted to authorized class assignments.
- [x] Mandatory audit logging for result submissions, verifications, rejections, publications, and promotions.
- [x] Soft deletion implemented to preserve historical academic transcripts.
- [x] Zero-setup local emulation mode allows full offline execution and automated test execution.
- [x] Professional jsPDF marksheet generation with school branding and signature placeholders.
