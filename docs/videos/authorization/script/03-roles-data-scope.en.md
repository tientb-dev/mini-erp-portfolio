# 03 · Roles & Data Scope (EN subtitles)

Building on the organization structure, Mini ERP uses roles to manage access permissions according to job responsibilities.

Each role groups action permissions, such as viewing sales contracts, creating purchase requisitions, or approving documents.

However, having permission to perform an action does not necessarily mean being allowed to perform it on all enterprise data.

That is why Mini ERP combines action permissions with data scopes.

Depending on the permission, data access can be based on the document creator, the responsible person, the assigned person, organization units, or all data.

For example, a sales employee may view contracts they are responsible for, while a sales manager may view contracts belonging to their department and its subordinate teams.

Importantly, data scopes are configured individually for each permission within a role.

A user may be allowed to view data across a broad scope, while editing or approving documents only within a narrower scope.

With this approach, businesses can define roles that reflect actual job responsibilities while controlling access according to the principle of least privilege.

## Shot list (video time, audio starts at 0.3 s)

| Time | Shot | Visual |
|---|---|---|
| 0.0–6.5 | A | Roles list (real UI) continuing scene 02, tag "Roles" → highlight SALES, PURCHASING, WAREHOUSE_MANAGER |
| 6.5–11.5 | B | Role SALES › Permissions: View sales contracts, Create purchase requisitions |
| 11.5–12.9 | B | Role SALES_HEAD › Permissions: Approve purchase requisitions |
| 12.9–23.4 | C | Graphic (ref. 03-A): Permission → Data Scope → "View contracts I am responsible for" |
| 23.4–32.0 | D | Graphic (ref. 03-B): Person-based → Organization-based → Enterprise-wide |
| 32.0–40.1 | E | Graphic (ref. 03-C): same permission, employee (Responsible person) vs manager (Unit & descendants), SALES → SALES-HCM / SALES-HN |
| 40.1–50.6 | F | Test role SALES_MANAGER › Permissions: View = My organization units and descendants; Create and update = Owned by me; Approve PR = Assigned to me |
| 50.6–58.3 | G | Graphic: Permission + Data Scope → Principle of least privilege |
| 58.3–59.6 | → 04 | Users › E1001 › Roles + tag "User roles" |
