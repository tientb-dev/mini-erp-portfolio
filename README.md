# mini-erp-portfolio

Modular Monolith Mini ERP for managing sales contracts, procurement, warehouse operations, inventory, serial numbers and approval workflows. A portfolio-quality MVP.

## Scope (MVP)
- Sales contracts (HĐ) with `DRAFT`/`ACTIVE`/`CANCELED`: whole-document save (header, lines, responsible Sales/PM, contract file), notes and history
- Purchase Requisition (PR) → Purchase Order (PO) → Goods Receipt Request (GRR) → Goods Receipt (GR)
- Goods Issue Request (GIR) from the PR lines of a HĐ (sales goods / materials) → Goods Issue (GI) choosing lots of that PR line
- Inventory per Warehouse + Part Number (PN), serial number (SN) tracking and history
- One-level approval, PR approval/receipt workflow with candidate groups, data scope, in-app notifications
- Protection against over-quantity, negative stock, duplicate SN and concurrent conflicts

Out of scope: accounting, payments, transfers between warehouses, bin-level stock, warranty/returns workflow, dashboards, external integrations.

Full business requirements (Vietnamese): [`docs/01`–`05`](docs/).

## Architecture
| Layer | Technology |
|---|---|
| Backend | NestJS + TypeScript |
| Frontend | React + TypeScript |
| Database | PostgreSQL |
| Style | Modular Monolith — one API, one web app, one database |

Modules: Identity & Access, Master Data, Sales Contracts, Procurement, Inbound, Outbound, Inventory, Workflow & Notifications.
Supporting stack: TypeORM, MUI + MUI X Data Grid, TanStack Query, React Hook Form + Zod, OpenAPI + Orval, react-i18next (vi/en).
Details: [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md), decisions in [docs/architecture/decisions/](docs/architecture/decisions/).

## Status
Business docs are the **MVP baseline**. Implemented: login + RBAC (`FUNCTION.ACTION`, warehouse scope, assigned approver), Products, Warehouses, Inventory balances, the inbound chain HĐ → PR → PO → GRR (API) → GR (API + UI), and outbound: GIR from PR lines with HĐ-line quota, GI with lot choice and SN reservation, and issue completion (API + UI). OA6 retired the deliverable-product confirmation and the available-stock (B/D) issue flows. Product code/name/UoM/SN flag lock after use.

Implementation assumptions: [docs/architecture/OPEN-QUESTIONS.md](docs/architecture/OPEN-QUESTIONS.md) §3.

## Run locally
Requires Node 22+, pnpm, Docker.
```bash
cp .env.example .env          # adjust secrets/ports if needed
pnpm install
pnpm db:up                    # PostgreSQL on 127.0.0.1:5442 (+ mini_erp_test database)
pnpm migrate                  # TypeORM migrations
pnpm seed                     # bootstrap ADMIN, default business roles, PCS UoM and HCM warehouse
pnpm dev:api                  # http://localhost:3100 (OpenAPI UI: /docs)
pnpm dev:web                  # http://localhost:5180 — sign in with SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD
pnpm test                     # API: Jest (unit + integration on mini_erp_test), Web: Vitest
```

For browser fixtures: `pnpm test` (API) leaves `mini_erp_test` migrated, seeded with fixture users and the Test fixture (five candidate groups filled, no forced password change), then `pnpm seed:demo` with `DATABASE_URL` set to the local `mini_erp_test`. After a manual Test reset, run the migrations, `pnpm --filter api seed --fixture-users` and `pnpm seed:test-fixture` (always targets `TEST_DATABASE_URL`). Run browser fixtures and API regression sequentially because each suite recreates `mini_erp_test` from the `mini_erp_test_template` database. [Clean Reset runbook](docs/runbooks/oa3-migration-deployment.md)

Before running API integration tests, verify the isolated PostgreSQL instance and set `TEST_DATABASE_URL` to its `mini_erp_test` database and `TEST_DATABASE_RESET_PORT` to its port. Jest refuses to run database setup on the configured runtime database's port when the runtime database has a different name.

Dossier files follow the database (OA6.1): Dev uses `DOSSIER_STORAGE_DIR` (default `.local/dossiers`). Whenever `DATABASE_URL` equals `TEST_DATABASE_URL` (integration tests, Test UAT), the API uses `TEST_DOSSIER_STORAGE_DIR` (default `.local/dossiers-test`) and refuses to start when it resolves to the Dev directory, because storage cleanup removes files its own database does not know.

## Production

Docker images (`deploy/*.Dockerfile`), the production Compose stack, bootstrap, backup/restore and update/rollback: [PROD2 deployment runbook](docs/runbooks/prod2-production-deployment.md).

## Repository layout
```
apps/api             NestJS API (TypeORM, migrations in src/database/migrations)
apps/web             React + Vite (MUI, TanStack Query, react-i18next)
docs/                business requirements (01–05, MVP baseline)
docs/architecture/   architecture, ADRs, open questions
docker-compose.yml   PostgreSQL
```

### Workflow Đề nghị mua hàng (PR #18)

Xem [ADR-0015](docs/architecture/decisions/ADR-0015-purchase-requisition-workflow.md) để cấu hình tập ứng viên Sales, PM, Receipt và PM phụ trách từng hợp đồng. Đặt cấu hình tập Sales và Receipt trước khi chạy demo seed.

Database đã áp dụng workflow PR có thể chạy `pnpm migrate` và `pnpm seed` để nâng cấp Common Notes/History và đồng bộ permission. Migration bổ sung giữ dữ liệu hiện có.

Trước khi triển khai workflow lần đầu, kiểm tra bảng `purchase_requisitions` trên đúng database đích. Migration `1732406400000-PrWorkflow` yêu cầu bảng rỗng và sẽ dừng nếu phát hiện PR cũ. Với dữ liệu test có thể bỏ, dùng database test mới hoặc script bên dưới sau khi xác minh môi trường. Nếu database development hoặc production còn PR cũ, dừng triển khai và thống nhất phương án dữ liệu trước khi chạy lại. Migration giữ nguyên dữ liệu và không tự động reset database.

Khi cần xóa fixture PR, dừng tiến trình đang ghi và xác minh đích là **database test Compose cục bộ**. Lệnh nối qua Unix socket bên trong container của dự án.

```powershell
Get-Content -Raw apps/api/src/database/scripts/reset-pr-test.sql |
  docker compose exec -T postgres psql -U mini_erp -d mini_erp_test -v verified_local_test=1
```

Script chỉ xóa PR và dữ liệu workflow, thông báo, ghi chú, lịch sử của PR. Nếu PO hoặc GIR đang tham chiếu PR, script dừng và rollback toàn bộ.
