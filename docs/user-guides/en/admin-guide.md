# Administrator Guide: Organization and Authorization

**Module:** Organization & Authorization Management · **Audience:** System administrators (ADMIN role) · **Document version:** AO4.1 · English · [Tiếng Việt](../vi/admin-guide.md)

> This guide shows administrators how to set up and run the organization structure, employees, accounts, roles, permissions, granted warehouses and workflow candidate groups. Everything is done in the user interface; no programming knowledge is needed.
>
> The examples use a **sample company** with 10 organization units, 15 employees and 9 business roles. Replace them with your own company's data.

**Conventions:**

- **System → Users** means: open the **System** menu at the right of the header, then choose **Users**.
- Button, tab and field names appear in **bold**, exactly as on screen.
- `PR.APPROVE` is a permission code. The Roles & permissions screen shows both the permission name and its code.
- Abbreviations: **PR** is a purchase requisition and **PO** a purchase order. Warehouse documents are receipt requests, goods receipts, issue requests and goods issues.
- Organization units, job titles, roles and employees are company data. In the screenshots they appear in Vietnamese, the language in which the sample company entered them.

![Main screen with the System menu open](../screenshots/en/00-01-main-system-menu.png)
*Figure: Main screen with the System menu open*

---

## Contents

1. [Organization and authorization overview](#1-organization-and-authorization-overview)
2. [Initial setup and the administrator account](#2-initial-setup-and-the-administrator-account)
3. [Setting up the organization structure](#3-setting-up-the-organization-structure)
4. [Setting up job titles](#4-setting-up-job-titles)
5. [Managing employees and accounts](#5-managing-employees-and-accounts)
6. [Configuring roles, permissions and data scopes](#6-configuring-roles-permissions-and-data-scopes)
7. [Assigning units, roles and warehouses](#7-assigning-units-roles-and-warehouses)
8. [Workflow configuration and candidate groups](#8-workflow-configuration-and-candidate-groups)
9. [Checking effective access](#9-checking-effective-access)
10. [Walkthrough: sales contracts and purchase requisitions](#10-walkthrough-sales-contracts-and-purchase-requisitions)
11. [Managing staff and organization changes](#11-managing-staff-and-organization-changes)
12. [Common configuration problems and solutions](#12-common-configuration-problems-and-solutions)

[Appendix A. Data scope reference](#appendix-a-data-scope-reference) · [Appendix B. Sample company configuration](#appendix-b-sample-company-configuration) · [Appendix C. Current limitations](#appendix-c-current-limitations)

---

## 1. Organization and authorization overview

### 1.1 Purpose

Every time a user performs an action, the system answers three questions:

1. **What may this person do?** This is decided by **permissions**.
2. **On which data may this person do it?** This is decided by **data scopes** and **granted warehouses**.
3. **Does the action follow the business rules?** For example, an activated contract cannot be edited, and only the assigned approver can approve.

An action succeeds only when all three conditions are met. Administrators follow the business rules like every other user.

### 1.2 Components and what each one does

| Component | Question it answers | Does it grant permissions? | Where to configure |
|---|---|---|---|
| **Organization structure** (units) | Which department does an employee belong to? Which department owns a document? | **No.** It only takes effect through the *My organization units* and *My organization units and descendants* scopes. | System → Organization structure |
| **Job title** | What position does an employee hold in a unit? | **No.** It is descriptive only. | System → Job titles |
| **Head of unit**, **Direct manager** | Who leads a unit, who manages whom? | **No.** For reference only. | Organization structure; the user's **Organization** tab |
| **Role** | A set of permissions for a job, such as Sales or Warehouse keeper. | **Yes.** Roles are the only source of permissions. | System → Roles & permissions |
| **Permission** | Which document types may the user view, create, approve or receive? | Assigned to roles. | The role's **Permissions** tab |
| **Data scope** | Within that document type, which documents may the user view or act on? | Set for each permission in a role. | The role's **Permissions** tab |
| **Granted warehouses** | Which warehouses' documents and inventory may the user work with? | **No.** It only limits warehouse data. | The user's **Warehouses** tab |
| **Candidate group** | Who can be selected as the responsible sales or PM on a contract, the PR approver or the PR receiver? | **No.** It only defines who can be selected. | System → Workflow configuration |

> ⚠️ **Three common misunderstandings:**
>
> - A head of unit does **not** automatically see the unit's data. To see it, the person needs a role with the *My organization units and descendants* scope.
> - Granted warehouses do **not** allow warehouse operations. The user still needs a role with permissions such as `GR.CREATE`.
> - Adding someone to a candidate group does **not** give them approval rights. The person still needs the group's required business permission.

### 1.3 How permissions are combined

- A user can hold several roles. Effective access is the **union** of the permissions of all **active** roles the user holds.
- There are no permissions granted directly to individuals, no inherited permissions and no "deny" permissions. To reduce access, remove a role or change it.
- When a permission has several data scopes, a document **only needs to match one of them**.
- There is no implicit read access. The creator or assignee of a document still needs the view permission (`X.VIEW`) with a matching scope to open it.

![Diagram: components that grant permissions, components that limit data, and candidate groups that select assignees](../screenshots/en/01-01-concept.svg)
*Figure: Components that grant permissions, components that limit data, and candidate groups that select assignees*

### 1.4 The ADMIN system role

- **ADMIN** is the only system role that administers the system. ADMIN always holds every permission and cannot be edited.
- Administration permissions, such as managing users, roles, the organization structure, workflow configuration and dossier configuration, are labeled **System role only**. They cannot be assigned to business roles.
- The system always keeps at least one active administrator.

**ADMIN self-administration limits.** To prevent administrators from locking themselves out or raising their own access, the system treats three groups of actions on the administrator's own account differently:

| Action group | Can ADMIN do it for their own account? | Notes |
|---|---|---|
| Change password, update email and phone | **Yes** | Like any user, from the **Account** menu (**Change password**, **Profile**). |
| Own organization assignments and granted warehouses | **Yes** | The change applies immediately to ADMIN's own data scope. |
| Add or remove roles, account actions (deactivate, reset password…), end own employment | **No** | If your company has another administrator with the required access, ask that person. |

---

## 2. Initial setup and the administrator account

### 2.1 Starting point

After deployment, the system contains:

- one administrator account (`admin`);
- the **ADMIN** role and a few sample roles;
- sample warehouses and units of measure;
- no organization units and no documents;
- five workflow candidate groups with no members.

> ℹ️ The sample roles are for reference only. Create roles that match your company's authorization matrix (section 6), then set unused sample roles to **Inactive** so that nobody selects them by mistake.

### 2.2 First sign-in

1. Sign in with the administrator account provided by the implementation team.
2. The system asks you to **Change your password to continue**. Enter a new password of at least 12 characters. A long passphrase is fine; special characters are not required.
3. After the change, all sessions end. Sign in again with the new password.

**Expected result:** the header shows **Master data**, **System**, the language switch, **Notifications** and **Account**. The left sidebar shows the operational modules **Sales**, **Purchasing** and **Warehouse**. The **Collapse menu** button at the bottom of the sidebar keeps only the icons (hover to see each function name); the browser remembers this choice for later visits.

### 2.3 Account policies to know

| Rule | What it means for administrators |
|---|---|
| Passwords have at least 12 characters | Applies to initial, temporary and new passwords. |
| Password change required | At first sign-in and after an administrator uses **Reset password**. |
| 5 wrong passwords in a row | The account is **Temporarily locked** for 15 minutes. An administrator can **Unlock** it earlier. |
| Password change or reset, account deactivation | All of the user's sessions end. |

### 2.4 Recommended setup order

Follow this order, because each step uses data from the previous one:

| # | Step | Section | Why in this order |
|---|---|---|---|
| 1 | Base master data: **Units of measure**, **Warehouses** | (Master data) | Warehouses must exist before they can be granted to users. |
| 2 | **Organization structure** | 3 | Employees need units to be assigned to. |
| 3 | **Job titles** | 4 | Each organization assignment needs a job title. |
| 4 | **Roles & permissions** | 6 | Roles must exist before they are given to users. |
| 5 | **Users**: employee, account, units, roles, warehouses | 5, 7 | |
| 6 | **Head of unit** | 7.4 | The head must be an employee currently in that unit. |
| 7 | Check **Effective access** | 9 | Catch mistakes before workflows start. |
| 8 | **Workflow configuration** (candidate groups) | 8 | Candidates are eligible only once they hold the permissions. |
| 9 | Test with a sample contract and PR | 10 | |

---

## 3. Setting up the organization structure

### 3.1 Purpose

The organization structure describes the company's units as a tree. The tree is used to:

- assign employees to units;
- set the **responsible organization unit** of contracts and PRs;
- evaluate the *My organization units* and *My organization units and descendants* scopes.

**The responsible organization unit is set when a document is created:**

| Creator's situation | Responsible organization unit |
|---|---|
| Belongs to one unit | That unit (shown read-only on the form). |
| Belongs to several units | The **primary unit** by default. The creator can choose another current unit in the **Responsible organization unit** field. |
| Has no organization assignment | *No organization unit*. The document then matches nobody's *My organization units* / *My organization units and descendants* scope. |

> ℹ️ The responsible organization unit is fixed after creation: it cannot be edited, it does not change when the creator moves to another unit, and a PR does not inherit the unit of its source contract. Assign employees to units **before** they start creating documents.

### 3.2 Designing the tree

- Design the tree around the actual **levels of data oversight**, not necessarily the formal org chart. If a department head needs to see the teams' data, make the teams child units of the department.
- Warehouse units, such as KHO-A, are only for assigning warehouse staff. **Warehouse access goes through granted warehouses**, not through units.

Sample company tree (unit names are company data and stay in Vietnamese):

```
CTY    Công ty mẫu         (Sample company)
├── BGD    Ban Giám đốc    (Board of directors)
├── KD     Phòng Kinh doanh (Sales department)
│   ├── KD-T1  Team Sales 1
│   └── KD-T2  Team Sales 2
├── DA     Phòng Dự án     (Projects department)
├── MH     Phòng Mua hàng  (Purchasing department)
└── KHO    Khối Kho        (Warehouse division)
    ├── KHO-A  Kho A (HCM)  (Warehouse A, Ho Chi Minh City)
    └── KHO-B  Kho B (HN)   (Warehouse B, Hanoi)
```

### 3.3 Procedure: create units

1. Open **System → Organization structure**.
2. Create the root unit: click **Add unit**, enter **Unit code** `CTY` and **Unit name** `Công ty mẫu`, leave **Parent unit** as *— Root unit —*, then click **Save**.
3. Create child units: hover over the parent unit in the tree and click the ⊕ **Add a child unit to {code}** button, or select the parent unit and click **Add child unit** at the top of its detail panel. The **Add child unit** dialog opens with the parent already filled in.
4. Repeat in **parent-first** order.

**Expected result:**

- The tree shows exactly three levels.
- Each unit has a subtitle such as "Level N · X child units · Y employees".
- **Head of unit** shows *Not assigned*. The head is chosen once the unit has employees (section 7.4).

![Organization structure tree and the General tab of the sales department](../screenshots/en/03-01-org-tree.png)
*Figure: Organization structure tree and the General tab of the sales department*

![Add child unit dialog with the parent filled in](../screenshots/en/03-02-add-child-unit.png)
*Figure: Add child unit dialog with the parent filled in*

### 3.4 Rules for editing and deactivating

| Action | Rule | Impact |
|---|---|---|
| **Change the parent unit** | All child units move along. The **Confirm parent change** dialog shows the position before and after and the number of affected staff assignments. | The *My organization units and descendants* scope of people in the old and new parent units changes. They may lose or gain access to documents of the moved branch. |
| **Deactivate** | Not allowed while the unit has active child units or active assignments. | The unit stays in the tree but cannot be chosen as a parent. |
| **Activate** | The parent unit must be active. | |

![Confirm parent change dialog](../screenshots/en/03-03-move-parent-confirm.png)
*Figure: Confirm parent change dialog (illustration, not saved)*

Every change to a unit is recorded on its **History** tab.

---

## 4. Setting up job titles

### 4.1 Purpose

A job title describes an employee's position in a unit, such as department head or warehouse keeper. Each organization assignment consists of a **unit** and a **job title**.

> ⚠️ Job titles **do not grant permissions**. Two people with the same "department head" title can have different access, depending on their roles.

### 4.2 Procedure

1. Open **System → Job titles** and click **Add job title**.
2. Enter the **Job title code** (up to 50 characters: letters, digits, underscore, hyphen or dot) and the **Job title name**.

Sample company job titles (company data, in Vietnamese): Quản trị hệ thống (system administrator), Giám đốc vận hành (chief operating officer), Trưởng phòng (department head), Nhân viên kinh doanh (sales staff), Quản lý dự án (project manager), Nhân viên mua hàng (purchasing staff), Thủ kho (warehouse keeper), Nhân viên kho (warehouse staff).

> 💡 Use generic titles such as "department head" for all departments, because the unit already tells you which department. This keeps the job title list short and easy to maintain.

### 4.3 Deactivating

An inactive job title can no longer be selected when assigning employees. A job title used by active employees **cannot be deactivated**. Ended assignments stay in history.

![Job titles list and the Add job title dialog](../screenshots/en/04-01-job-titles.png)
*Figure: Job titles list and the Add job title dialog*

---

## 5. Managing employees and accounts

### 5.1 Employee and account are separate concepts

| Concept | Status | Meaning |
|---|---|---|
| **Employee** | Employed / Employment ended | A person in the organization. An employee can belong to units, be a head of unit or a direct manager **without an account**. |
| **Account** | Active / Deactivated / Temporarily locked / None | The right to sign in. Only an active account has effective access. |

Example: a director who does not use the system can still be an employee and head a unit without an account.

### 5.2 Add a user

1. Open **System → Users** and click **Add user**.
2. On the **General** tab, enter the **Employee code** (cannot be changed after creation), **Full name**, **Email** and **Phone**.
3. If the person needs to sign in, open the **Account** tab, select **Create a sign-in account with the employee**, then enter the **Username** (not case-sensitive, cannot be changed once granted) and the **Initial password** (at least 12 characters).
4. Complete the **Organization**, **Roles** and **Warehouses** tabs (section 7), then click **Save**.

**Expected result:** the user's detail page opens. The account is **Active** and marked **Must change password**.

> 🔒 Send the initial password to the user through a private channel. Never put passwords in group emails or shared documents.

![Add user: the Account tab with the sign-in account option](../screenshots/en/05-01-add-user.png)
*Figure: Add user: the Account tab with the sign-in account option (illustration, not saved)*

![Users list](../screenshots/en/05-02-users-list.png)
*Figure: Users list*

### 5.3 Account actions

Account actions are on the **Account** tab, in view mode (not edit mode). Each action asks for confirmation.

| Action | When to use | Effect |
|---|---|---|
| **Grant account** | An employee without an account now needs to sign in. | The account is active at once with the initial password. The user must change it at first sign-in. |
| **Reset password** | The user forgot the password. The administrator enters a **Temporary password** (at least 12 characters) in the dialog. | All sessions end and the account is unlocked. The user must change the temporary password at the next sign-in. |
| **Deactivate account** | Suspend access. | The user cannot sign in and all sessions end. Roles, organization assignments and granted warehouses are **kept**. |
| **Activate account** | Reopen a deactivated account. | The user can sign in again with the current password. Old sessions do not come back. |
| **Unlock** | The account is locked after too many failed sign-ins. | Removes the temporary lock. The user can sign in right away. |

![Confirm password reset dialog](../screenshots/en/05-03-reset-password-confirm.png)
*Figure: Confirm password reset dialog (illustration, not saved)*

### 5.4 Ending and restoring employment

- **End employment**: the account is deactivated, all sessions end and the employee has no effective access. Units, job titles, roles and granted warehouses are kept for reference.
  - **Condition:** the employee is no longer the head of a unit or the direct manager of anyone. Change those relationships first.
- **Reactivate employee**: the employee is employed again. The account is **not reactivated automatically**; click **Activate account** separately.
  - **Condition:** the current units, job titles and direct manager must be active.

### 5.5 The user's own profile

Each user can open their **Profile** from the **Account** menu. The profile has three tabs: General, Organization, Roles & warehouses. Users can change only their own **email** and **phone**. Everything else is managed by administrators.

---

## 6. Configuring roles, permissions and data scopes

This is the most important part of the authorization setup.

### 6.1 Role design principles

- **Design roles around job responsibilities**, such as Sales, Sales department head or Warehouse keeper. Do not create a role per person.
- **Give roles according to each user's actual responsibilities.** A person with several responsibilities can hold several roles; effective access is the union of the roles. Before adding a role, check that the combined access does not exceed the person's responsibilities.
- **Do not split roles by warehouse or by department.** Warehouses are distinguished by granted warehouses. Departments are distinguished by organization assignments combined with the *My organization units* or *My organization units and descendants* scope.
- **Least privilege.** Grant only the permissions and scopes the job needs. Do not grant *All data* when *My organization units and descendants* or *Owned by me* is enough.
- To act on a document, a role also needs the **view permission** for that document.

### 6.2 Permissions

Permissions are grouped by module: Master data, Document dossier, Sales contracts, Purchase requisitions, Purchase orders, Inbound, Outbound, Inventory and System administration. Each permission has the form **Object.Action**:

| Action | Meaning | Example |
|---|---|---|
| `VIEW` | View lists and details | `PR.VIEW` |
| `CREATE` | Create, edit and submit one's own documents | `SALES_CONTRACT.CREATE` |
| `APPROVE` | Approve or reject | `PR.APPROVE`, `GI.APPROVE` |
| `RECEIVE` | Receive a PR | `PR.RECEIVE` |
| `ASSIGN_PM` | Assign the responsible PM of a contract | `SALES_CONTRACT.ASSIGN_PM` |
| `REASSIGN` | Reassign a pending PR task | `PR.REASSIGN` |
| `DOSSIER_MANAGE` | Manage a PR's document dossier | `PR.DOSSIER_MANAGE` |
| `DECLARE_DETAILS`, `COMPLETE` | Declare goods receipt details, confirm issue completion | `GR.DECLARE_DETAILS`, `GIR.COMPLETE` |

### 6.3 Data scopes

A data scope answers the question: **within this document type, which documents may the user act on?**

> ℹ️ Data scopes currently apply only to **Sales contracts** and **Purchase requisitions**. Other permissions show *No data scope required*. Warehouse documents are limited by **granted warehouses** (section 7.3).

| Scope (name on screen) | A document matches when… |
|---|---|
| **All data** | Always. Selecting this scope removes the others. |
| **Created by me** | The user created the document. |
| **Owned by me** | The user is the responsible sales or PM of the contract. For a PR, the responsible sales or PM of the source contract counts. |
| **Assigned to me** | The PR is assigned to the user, including past assignments under the PR rules. |
| **My organization units** | The document's responsible organization unit is one of the user's current units. |
| **My organization units and descendants** | The responsible organization unit is one of the user's current units or a unit below it. |

Each permission shows only the scopes it supports. For example, `PR.CREATE` has neither *All data* nor *Assigned to me*.

**Choosing scopes by position:**

| Position | Needs to see | Suggested scopes |
|---|---|---|
| Staff who do the work (Sales, PM) | Documents they created or own | Created by me + Owned by me |
| Approvers | Documents assigned to them | Assigned to me |
| Department heads | All documents of the department and its teams | My organization units and descendants (plus *Assigned to me* if they also approve) |
| Shared service teams (Purchasing) | All PRs, to receive them | All data (view) + Assigned to me (receive) |

### 6.4 Procedure: create a role

1. Open **System → Roles & permissions** and click **Add role**. You can click **Copy** on an existing role to start from a similar one.
2. On the **General** tab, enter the **Role code** (uppercase letters, digits and `_`, 2–50 characters, cannot be changed after creation), the **Role name** and the **Description**.
3. On the **Permissions** tab:
   - Search by **Name or permission code**, or expand each module.
   - Select the permissions to grant.
   - For permissions with scopes, choose one or more scopes in **Select a data scope**.
   - Use the **Missing data scope** filter or the **Go to missing scope** button to review before saving.
4. Click **Save role**. The **Confirm saving the role** dialog summarizes granted permissions, revoked permissions, scope changes and the number of affected members.

**Example: the sales department head role (`R_SALES_HEAD`)**

| Permission | Scope | Reason |
|---|---|---|
| `SALES_CONTRACT.VIEW` | My organization units and descendants | See the contracts of Team Sales 1 and 2 |
| `PR.VIEW` | Assigned to me + My organization units and descendants | See PRs assigned for approval and the department's PRs |
| `PR.APPROVE` | Assigned to me | Approve only PRs assigned to them |
| `CUSTOMER.VIEW`, `PRODUCT.VIEW`, `WAREHOUSE.VIEW` | (not required) | Look up master data |
| `GIR.VIEW`, `GIR.APPROVE` | (not required, limited by warehouse) | Approve issue requests |

**Expected result:**

- A scoped permission **cannot be saved** without a scope.
- Administration permissions are labeled **System role only** and cannot be selected.

![Permissions tab of the sales department head role](../screenshots/en/06-01-role-permissions.png)
*Figure: Permissions tab of the sales department head role*

![A permission selected without a data scope](../screenshots/en/06-02-missing-scope.png)
*Figure: A permission selected without a data scope (illustration, not saved)*

![Confirm saving the role dialog](../screenshots/en/06-03-role-save-confirm.png)
*Figure: Confirm saving the role dialog (illustration, not saved)*

### 6.5 Adding users to a role

There are two equivalent ways:

- From the role: **Users** tab → **Add users** → select people → **Add to role**.
- From the user: the **Roles** tab (section 7.2).

Removing a user from a role **does not delete** the user.

### 6.6 Deactivating and activating a role

- **Deactivate**: the role's users lose its permissions from their next action. Permissions from their other roles stay. The role's permissions and members are kept, so it can be reactivated later.
- **Activate**: the permissions apply again from the next action.
- Change the status with the **Deactivate** / **Activate** button in view mode.

### 6.7 Impact of role changes

- Changes apply **from the members' next action**. Users do not need to sign in again.
- Revoking a view permission can stop users from **opening** documents they are working on.
- Revoking permissions can make candidate group members **Ineligible** (section 8). Check **Workflow configuration** after changing roles used in workflows.
- The role's **History** tab records every change to permissions, scopes and members.

---

## 7. Assigning units, roles and warehouses

Open **System → Users**, select the user and click **Edit**. Changes on the **Organization**, **Roles** and **Warehouses** tabs are saved together. When you save, the **Confirm saving the user** dialog summarizes the changes.

![Confirm saving the user dialog](../screenshots/en/07-01-user-save-confirm.png)
*Figure: Confirm saving the user dialog (illustration, not saved)*

### 7.1 Organization assignments (Organization tab)

- An employee can belong to **several units**. Each assignment has a unit, a job title and a start date.
- Once assigned, an employee must have exactly **one primary unit**. Other units are shown as **Secondary**. The first unit is always the primary unit.
- **The primary unit is the default responsible organization unit** of contracts and PRs the person creates. People with several units can choose another current unit at creation; people without assignments create documents with *No organization unit* (section 3.1).
- The *My organization units* and *My organization units and descendants* scopes consider **all** current units, primary and secondary.
- The **Direct manager** is set per assignment. The direct manager must be active, cannot be the employee themselves and cannot create a management loop.

Steps:

1. Click **Add unit**, choose the unit, job title and direct manager (if any), then click **Apply**.
2. To change the primary unit, open the assignment of the new unit and mark it as primary. The old primary unit becomes secondary automatically.
3. To leave a unit, choose **End assignment**. The assignment history is kept.

![Organization tab of the sales department head](../screenshots/en/07-02-user-org-tab.png)
*Figure: Organization tab of the sales department head*

You can also add employees from the unit itself: **Organization structure** → select the unit → **Members** tab → **Add employee**.

### 7.2 Roles (Roles tab)

- The user must **have a sign-in account** before receiving roles.
- The user's access is the union of the permissions of their active roles.
- Give roles according to actual responsibilities (section 6.1). For example, a department head who approves PRs and also creates contracts can hold both the sales department head role and the Sales role. When a responsibility ends, remove the matching role.

### 7.3 Warehouses (Warehouses tab)

**Granted warehouses** limit the warehouse data a user works with:

- receipt requests, goods receipts, issue requests and goods issues can be created, approved or processed only in granted warehouses;
- warehouse document lists and inventory show only granted warehouses;
- the approver list for a warehouse document shows only people with the approval permission **and** the document's warehouse.

> ⚠️ Granted warehouses do not grant permissions. A warehouse keeper granted the HCM warehouse but without `GR.APPROVE` still cannot approve goods receipts.

**Sample company:**

| User | Granted warehouses | Reason |
|---|---|---|
| Warehouse keeper A, warehouse staff A | HCM | Work only at warehouse A |
| Warehouse keeper B, warehouse staff B | HN | Work only at warehouse B |
| Sales, PM | HCM, HN | Create issue requests for both warehouses |
| Sales and projects department heads | HCM, HN | Approve issue requests for both warehouses |
| COO | HCM, HN | Approve goods issues, view inventory of both warehouses |
| Admin | (not granted in the sample configuration) | Admin does not process warehouse documents in the sample. If granted a warehouse, admin appears in the approver list for that warehouse's documents (section 12, problem 8). |

![Warehouses tab of warehouse keeper A](../screenshots/en/07-03-user-warehouse-tab.png)
*Figure: Warehouses tab of warehouse keeper A*

### 7.4 Assigning the head of a unit

Do this **after** employees are assigned:

1. **System → Organization structure** → select the unit → **General** tab → **Edit**.
2. Choose the **Head of unit** from the employees currently in the unit.

Sample company heads: BGD → coo; KD → tp.kd; DA → tp.da; MH → tp.mh; KHO-A → tk.a; KHO-B → tk.b. CTY, KD-T1, KD-T2 and KHO have no head. A head is optional; do not add a secondary assignment only to make someone head of a unit.

**Expected result:**

- Choosing someone outside the unit is rejected.
- The chosen person's effective access **does not change**.

---

## 8. Workflow configuration and candidate groups

### 8.1 Purpose

A **candidate group** defines **who can be selected** for a business step of a contract or PR. There are five fixed groups:

| Group | Used when | Required business permission |
|---|---|---|
| **Responsible sales for contracts** | Choosing the responsible sales on a contract | Create and update sales contracts (`SALES_CONTRACT.CREATE`) |
| **Responsible PM for contracts** | Choosing the responsible PM on a contract | Create purchase requisitions (`PR.CREATE`) |
| **PR approval – Sales route** | Choosing the approver of a PR created by sales | Approve purchase requisitions (`PR.APPROVE`) |
| **PR approval – PM route** | Choosing the approver of a PR created by a PM | Approve purchase requisitions (`PR.APPROVE`) |
| **PR receipt** | Choosing the PR receiver (shared by both routes) | Receive purchase requisitions (`PR.RECEIVE`) |

Purchase orders and warehouse documents **do not** use candidate groups. For these documents, the creator chooses the approver from the people with the approval permission (and the document's warehouse, for warehouse documents).

### 8.2 Members and eligibility

- Members can be **Roles** (every user of the role) or individual **Users**. Candidates are the union of both sources.
- A candidate is **Eligible** when the account is active, the employee is employed, the source role is active and the person **holds the required business permission**. The permission can come from any of the person's roles.
- If a condition is missing, the candidate is shown as **Ineligible** with a reason: *Role inactive*, *No account*, *Employee inactive*, *Account inactive* or *Missing business permission*.
- Configuring members **does not grant permissions** and **does not reassign** documents in progress.

**Eligibility at group level differs from eligibility on a specific document.** The **Eligible candidates** list in Workflow configuration checks only the general conditions above. When people are selected on a contract or PR, the system adds checks for that document, so the selection list can be **shorter**:

| Step | Additional check on the document |
|---|---|
| Responsible sales / PM on a contract | The selected person must have a scope that fits the contract after the assignment (for example, a PM needs to view that contract and have scopes for `PR.CREATE` and `PR.VIEW`). The responsible sales is checked again when the contract is activated. |
| PR approver and receiver | The PR creator is excluded. The approval/receipt permission is checked **again at processing time**: someone who was selected but later lost eligibility cannot process the step. |

So when a user reports "my name is not in the list" although they are eligible at group level, check that person's data scope for the specific document (section 9).

> 💡 Add members **by role**. When a new sales person joins, you only give them the Sales role; they become a candidate automatically without changing the workflow configuration.

### 8.3 Procedure

1. Open **System → Workflow configuration** and choose the document type **Sales contract** or **Purchase requisition**. The list also contains purchase orders and warehouse documents, but these only show a workflow description and have no candidate groups.
2. The right side shows the workflow diagram and the **Processing steps** table with the columns Step, Configured members, Eligible candidates and Actions.
3. Click **Edit** on the step to configure. In the **Candidate group configuration** dialog, use **Add role** or **Add user**.
4. Click **Save**. The **Confirm configuration save** dialog lists the members added and removed. If no eligible person would remain in the group, the system warns you.
5. Click the **N people** link in the Eligible candidates column to review the candidate list.

**Sample company configuration:**

| Group | Members | Expected eligible candidates |
|---|---|---|
| Responsible sales for contracts | Role R_SALES | sales1, sales2, sales3 |
| Responsible PM for contracts | Role R_PM | pm1, pm2 |
| PR approval – Sales route | Role R_SALES_HEAD | tp.kd |
| PR approval – PM route | Role R_PM_HEAD | tp.da |
| PR receipt | Role R_PURCHASING | nv.mh |

![Workflow configuration for purchase requisitions](../screenshots/en/08-01-workflow-pr.png)
*Figure: Workflow configuration for purchase requisitions*

![Candidate group configuration dialog](../screenshots/en/08-02-candidate-group-editor.png)
*Figure: Candidate group configuration dialog*

![Eligible candidates dialog](../screenshots/en/08-03-eligible-candidates.png)
*Figure: Eligible candidates dialog*

### 8.4 Impact of changes

- Changes apply only to **the next selection**. People already assigned on documents stay assigned.
- If an assigned person loses eligibility, for example by leaving the company, the document warns that *the assignee is no longer eligible to process this step*. See section 11.3.
- Each step's **History** tab keeps the configuration versions.

---

## 9. Checking effective access

### 9.1 Purpose

The user's **Effective access** tab shows the permissions that **actually apply** from all active roles, with their data scopes, the organization units in scope and the granted warehouses. Use it to check the configuration after setup or changes, and whenever a user reports "I can't see it" or "I can't do it".

### 9.2 How to read it

1. **System → Users** → select the user → **Effective access** tab.
2. The summary line shows **N effective permissions**, **N roles applied** and **N permissions with a source missing a data scope**.
3. Filter by status:

| Status | Meaning | What to do |
|---|---|---|
| **No scope required** | The permission applies with no scope limit (it may still be limited by warehouse). | — |
| **Valid scope** | The permission applies with the selected scopes. | Compare the scopes with your design. |
| **Has a source missing scope** | The permission still applies through another role, but a role granting it has no scope selected. | Add a scope to that role. |
| **No valid source** | Every role granting the permission lacks a scope, so the permission **does not apply**. | Add the scope now. |

4. Click the arrow at the start of a permission row to open its details: the source role (**Granted by**), the **Organization units in scope** and the **Assigned warehouses**.

![Effective access tab of the sales department head](../screenshots/en/09-01-effective-access.png)
*Figure: Effective access tab of the sales department head*

![PR.VIEW details with the organization units in scope](../screenshots/en/09-02-permission-detail.png)
*Figure: PR.VIEW details with the organization units in scope*

### 9.3 Post-setup checklist (sample company)

| User | Expected in Effective access |
|---|---|
| tp.kd | `PR.VIEW` = Assigned to me + My organization units and descendants; units in scope: KD, KD-T1, KD-T2 |
| tp.da | **No** `SALES_CONTRACT.VIEW` (see Appendix C) |
| tk.a | No `PO.VIEW`; granted warehouses: HCM only |
| coo | `GI.APPROVE`; granted warehouses: HCM, HN |
| sales1 | `SALES_CONTRACT.VIEW` = Created by me + Owned by me |

### 9.4 When there is no effective access

Instead of the permission list, the Effective access tab shows a message when:

- the user has no sign-in account;
- the account is inactive.

---

## 10. Walkthrough: sales contracts and purchase requisitions

This section shows how the configuration in sections 3–9 works in daily operations. The walkthrough stops at **PR receipt**.

### 10.1 Sales contract scenario

| # | User | Action | Result | Deciding configuration |
|---|---|---|---|---|
| 1 | sales1 | **New contract** for customer KH-001. Choose **Responsible sales** sales1 and **Responsible PM** pm1, attach the contract file, then **Activate contract**. | Succeeds. The sales list shows only the 3 sales people; the PM list shows only pm1 and pm2. | Candidate groups for responsible sales/PM; responsible unit = KD-T1 (sales1's primary unit). |
| 2 | sales2 | Open the contract list | Does **not** see the contract from step 1 | Created by me + Owned by me scopes |
| 3 | sales3 | Create and activate a contract for KH-002 | Succeeds; responsible unit = KD-T2 | |
| 4 | tp.kd | Open the contract list | Sees both contracts | My organization units and descendants scope at KD |
| 5 | pm1 | Open the contract list | Sees the contract from step 1 (as responsible PM); does not see the contract from step 3 | Owned by me scope |
| 6 | tp.da | **Sales contracts** menu | No view access | As currently designed (Appendix C) |

![Responsible sales selection on the contract form](../screenshots/en/10-01-sc-sales-picker.png)
*Figure: Responsible sales selection on the contract form*

**Notes on contracts:**

- **Responsible sales** and **Responsible PM** are both required to activate a contract (together with at least one item line and the contract file). Both can be empty while saving a draft.
- The responsible sales cannot be changed after activation.
- The PM can be changed on an activated contract with **Reassign PM**. The person doing it needs `SALES_CONTRACT.ASSIGN_PM` and must enter a reason.
- An activated contract cannot be edited and cannot return to Draft. PRs can be created only from activated contracts.

### 10.2 Purchase requisition scenario

A PR has two **workflow routes**, decided by the creator's responsibility on the **activated source contract**:

| PR creator on the source contract | Route |
|---|---|
| Is the **responsible sales** | Sales route (group PR approval – Sales route) |
| Is the **responsible PM** | PM route (group PR approval – PM route) |
| Is both responsible sales and PM | The creator chooses the route |
| Is neither responsible sales nor PM | **Cannot create a PR** from this contract, even with `PR.CREATE` on a unit scope |

The source contract must be **Active**. After approval, both routes go to the shared **Receipt** step.

> ℹ️ Purchasing receives PRs; it does not create PRs on behalf of sales or PMs. For someone to create a PR for a contract, that person must be the contract's responsible sales or PM.

```
Creation ──► Approval (PR approval – Sales route | PR approval – PM route) ──► Receipt (PR receipt) ──► Done
```

| # | User | Action | Result | Deciding configuration |
|---|---|---|---|---|
| 7 | sales1 | Create a sales-goods PR from the step 1 contract, choose the **Approver** and **Receiver**, then **Submit for approval** | PR is **Waiting for approval**. The approver can only be chosen from PR approval – Sales route (tp.kd). | Candidate groups; `PR.CREATE` Created by me/Owned by me |
| 8 | tp.kd | Open the PR and click **Approve** | PR is **Waiting for receipt**; the task moves to nv.mh | `PR.APPROVE` Assigned to me |
| 9 | pm1 | Create a materials PR from the step 1 contract and **Submit for approval** | The approver is tp.da; tp.da sees the PR | PR approval – PM route; `PR.VIEW` Assigned to me |
| 10 | sales2 | Open the PR list | Does not see the PRs from steps 7 and 9 | Created by me/Owned by me scopes |
| 11 | nv.mh | Open the PR list and **Receive** the PR from step 7 | Sees all PRs; the PR becomes **Done** | `PR.VIEW` All data; `PR.RECEIVE` Assigned to me |
| 12 | admin | Open a pending PR and choose **Reassign** | The action is available | In the sample configuration, only ADMIN holds `PR.REASSIGN` |

![Completed PR detail showing the responsible organization unit](../screenshots/en/10-03-pr-detail.png)
*Figure: Completed PR detail showing the responsible organization unit*

![The PR's Approvers tab: Sales route and the person at each step](../screenshots/en/10-04-pr-approvers-tab.png)
*Figure: The PR's Approvers tab: Sales route and the person at each step*

**Reassigning a PR.** **Reassign** transfers the **pending** task (Approval or Receipt step) to another person in the same round. Three kinds of user can reassign:

| Who | Condition |
|---|---|
| The PR creator | Has `PR.CREATE` with a scope matching the PR |
| A holder of `PR.REASSIGN` | The `PR.REASSIGN` scope matches the PR. `PR.REASSIGN` is a business permission, not an administration permission, so it can be given to business roles (for example, a purchasing coordinator). The sample configuration grants it only to ADMIN. |
| The current receiver | Only at the Receipt step, while that person is the assignee and still eligible |

Common conditions: the person must be able to **view the PR** (`PR.VIEW` with a matching scope, such as *Created by me*, *Assigned to me* or *All data*); a reason is required; the new person must differ from the current one and be **eligible** in the step's candidate group. The previous assignee is notified, the new one receives the task, and the PR history records the change.

### 10.3 How the components work together

For `tp.kd` to approve a PR created by `sales1`, **all** of the following must hold:

1. tp.kd has a role with `PR.APPROVE` and `PR.VIEW` on the *Assigned to me* scope. These are the **permissions**.
2. tp.kd's role is a member of **PR approval – Sales route**. This is the **candidate group**.
3. sales1 selects tp.kd when submitting. This is the **assignment on the document**.
4. tp.kd's account is active and the employee is employed. This is the **status**.

In addition, tp.kd sees all PRs of the department through the *My organization units and descendants* scope, but **can approve only PRs assigned to them**.

---

## 11. Managing staff and organization changes

General rule: changes to units, roles and warehouses take effect **from the user's next action**. Existing documents keep their **responsible organization unit** and **assignees**.

### 11.1 New employee

1. **Add user** with an account (section 5.2).
2. Assign the primary unit and job title, give roles and grant warehouses (section 7).
3. Check the **Effective access** tab.
4. If the person's role is a candidate group member, the person becomes a candidate automatically. Confirm in **Workflow configuration**.

### 11.2 Internal transfer

Example: sales3 moves from Team Sales 2 to Team Sales 1.

1. On the **Organization** tab, **Add unit** KD-T1 and mark it as primary, then **End assignment** at KD-T2.
2. Save and review the confirmation dialog. Permissions with *My organization units* or *My organization units and descendants* scopes may change with the new assignment.

**Impact:**

- Contracts and PRs sales3 already created **stay with KD-T2**. sales3 still sees them through the Created by me/Owned by me scopes.
- Documents sales3 creates after the transfer belong to KD-T1.
- If the person is the head of a unit, change the head before ending the assignment.

### 11.3 Employee leaving

1. Check documents waiting for this person, such as PRs waiting for approval or receipt. Use **Reassign** (section 10.2) to move the task to someone else in the same step. A reason is required.
   - If the dialog says **No suitable replacement assignee is available**: decide who will **actually take over** the responsibility (for example, the new department head or an acting deputy). Give that person the role matching the responsibility (section 7.2), check that they are **Eligible** in **Workflow configuration**, then reassign.
   - If nobody has taken over yet, the PR creator can **Recall** the PR with a reason (the PR returns to Draft) and submit it again once a suitable person is available.
   - Do not give a role to someone without the business responsibility just to make them appear in the selection list.
2. If the person is the responsible sales or PM of a contract: the PM can be changed with **Reassign PM**. The responsible sales cannot be changed after the contract is activated (see section 12).
3. Change the **Head of unit** and the **Direct manager** of people this person manages.
4. Click **End employment**. The account is deactivated and all sessions end.

> ℹ️ You do not need to remove roles or warehouses. An employee whose employment has ended has no effective access, and the data is kept for history.

### 11.4 Temporary leave or suspended access

Use **Deactivate account**. The user's configuration is kept. When the person returns, click **Activate account**.

### 11.5 Restructuring

- **Splitting or merging departments:** create the new units, move staff assignments, move child units by changing their parent, then **Deactivate** the old unit once it has no child units and no employees.
- **Moving a branch to another department:** read the **Confirm parent change** dialog carefully. The old department head loses, and the new one gains, access to the branch's documents through the *My organization units and descendants* scope.
- Old documents keep their original responsible unit, but that unit's position in the tree changes. Who sees old documents through unit scopes is therefore based on the **current tree**.

### 11.6 Changing the authorization policy

1. Edit the role. Read the **Confirm saving the role** dialog to see how many members are affected.
2. Check the **Effective access** of a representative user.
3. If the changed permission is the required business permission of a candidate group, check **Workflow configuration**.

---

## 12. Common configuration problems and solutions

| # | Symptom | Common cause | Solution |
|---|---|---|---|
| 1 | The user sees the **Access denied** page (403) | Missing the page's permission | Check Effective access; give a role with the matching `VIEW` permission |
| 2 | Opening a document shows **Page not found** (404) although it exists | The document is outside the user's data scope. The system does not reveal documents the user may not view. | Check the `X.VIEW` scope and the document's responsible organization unit |
| 3 | A department head cannot see the teams' documents | The role lacks *My organization units and descendants*; the teams are not child units of the department; or the head is not assigned to the department | Fix the scope, the tree or the assignment. Setting the Head of unit does not solve this. |
| 4 | A permission is on the role but not effective | A scoped permission has no scope (*No valid source*); the role is inactive; the account is deactivated | Add the scope, activate the role or the account |
| 5 | The selection list for responsible sales/PM, PR approver or receiver is empty | The candidate group has no members; all members are **Ineligible**; or the candidates have no scope fitting this document (section 8.2) | Check Workflow configuration → candidate link → reason column, then the Effective access of the person to select |
| 6 | A role was added to a candidate group but nobody is eligible | The role lacks the required business permission | Confirm which role is actually responsible for the step. If the role is right but misconfigured, add the permission according to the approved matrix. Otherwise, remove the role from the group and add the right one. **Do not** grant extra permissions just to make a user appear in the group. |
| 7 | No approver can be selected for a warehouse document | The approver lacks the document's warehouse or the `<document>.APPROVE` permission | Grant the warehouse or a suitable role |
| 8 | Admin appears in the approver list of a PO or warehouse document | ADMIN holds every permission. For POs, admin always appears (POs are not limited by warehouse); for warehouse documents, only when admin is granted the warehouse. | Do not choose admin as a business approver. Grant warehouses to admin only when admin really needs to work with warehouse documents; admin then appears in the approver list for that warehouse. |
| 9 | Warehouse staff can create goods receipts but see no Approve button | As designed: approving goods receipts is the warehouse keeper's permission (`GR.APPROVE`) | — |
| 10 | A unit or job title cannot be deactivated | Active child units or assignments remain; the job title is in use | End the assignments or deactivate the child units first |
| 11 | **End employment** is not possible | The employee is a head of unit or a direct manager | Change those relationships first |
| 12 | A role cannot be given to a user | The user has no sign-in account | **Grant account** first |
| 13 | An administration permission cannot be given to a business role | As designed: administration permissions are for ADMIN only | — |
| 14 | The document warns that *the assignee is no longer eligible to process this step* | The assignee left, lost permissions or the role was deactivated | Restore eligibility; **Reassign** by a person with the required permissions and conditions (section 10.2); or the creator recalls the document |
| 15 | Admin cannot change their own roles or account | As designed, to protect administrators (section 1.4) | If your company has another administrator with the required access, ask that person |
| 16 | A **Data has changed** message appears when saving | Someone else just updated the same data | Note your changes, click **Reload data**, then repeat |
| 17 | Sign-in reports a locked account | 5 wrong passwords | Wait 15 minutes, or an administrator uses **Unlock** / **Reset password** |

**General troubleshooting when a user reports "I can't see it" or "I can't do it":**

1. Is the account active and is the employee employed?
2. Does the **Effective access** tab contain the required permission, and does it apply?
3. Does the data scope match the document? Check the creator, the responsible people, the assignee and the responsible organization unit.
4. For warehouse documents: is the user granted the document's warehouse?
5. For contracts and PRs: is the user in the candidate group and assigned on the document?
6. Does the document status allow the action? For example, an activated contract, or a PR not at the user's step.

---

## Appendix A. Data scope reference

The full list of scopes supported by each contract and PR permission. The Permissions screen shows only these scopes for each permission. Legend: ● supported; — not supported.

| Permission | All data | Created by me | Owned by me | Assigned to me | My organization units | My organization units and descendants |
|---|---|---|---|---|---|---|
| `SALES_CONTRACT.VIEW` | ● | ● | ● | — | ● | ● |
| `SALES_CONTRACT.CREATE` | ● | ● | ● | — | ● | ● |
| `SALES_CONTRACT.ASSIGN_PM` | ● | ● | ● | — | ● | ● |
| `PR.VIEW` | ● | ● | ● | ● | ● | ● |
| `PR.CREATE` | — | ● | ● | — | ● | ● |
| `PR.APPROVE` | ● | — | — | ● | ● | ● |
| `PR.RECEIVE` | ● | — | — | ● | ● | ● |
| `PR.REASSIGN` | ● | ● | ● | ● | ● | ● |
| `PR.DOSSIER_MANAGE` | ● | ● | ● | ● | ● | ● |

- `SALES_CONTRACT.CONFIGURE` and `PR.CONFIGURE` are configuration permissions with no scope. `SALES_CONTRACT.CONFIGURE` is for ADMIN only.
- All other permissions show *No data scope required*. The *Assigned warehouses* scope is not offered for any permission on the Permissions screen; warehouse documents are limited directly by the user's **Warehouses** tab.
- For contracts and PRs, scopes are also checked at **creation**: for example, `SALES_CONTRACT.CREATE` with *Created by me* allows creating a contract because the creator is the user.

## Appendix B. Sample company configuration

> ℹ️ This is a **recommended sample configuration** used by the examples in this guide. It does not describe the complete current state of any particular environment. A real environment may have additional roles, employees or data; check it with the **Effective access** tab (section 9).

### B.1 Employees

| Username | Primary unit | Job title | Role | Granted warehouses |
|---|---|---|---|---|
| admin | CTY | Quản trị hệ thống | ADMIN | — |
| coo | BGD | Giám đốc vận hành | R_COO · Giám đốc vận hành | HCM, HN |
| tp.kd | KD | Trưởng phòng | R_SALES_HEAD · Trưởng phòng Kinh doanh | HCM, HN |
| sales1, sales2 | KD-T1 | Nhân viên kinh doanh | R_SALES · Nhân viên kinh doanh | HCM, HN |
| sales3 | KD-T2 | Nhân viên kinh doanh | R_SALES · Nhân viên kinh doanh | HCM, HN |
| tp.da | DA | Trưởng phòng | R_PM_HEAD · Trưởng phòng Dự án | HCM, HN |
| pm1, pm2 | DA | Quản lý dự án | R_PM · Quản lý dự án | HCM, HN |
| tp.mh | MH | Trưởng phòng | R_PURCHASING_HEAD · Trưởng phòng Mua hàng | HCM, HN |
| nv.mh | MH | Nhân viên mua hàng | R_PURCHASING · Nhân viên mua hàng | HCM, HN |
| tk.a / tk.b | KHO-A / KHO-B | Thủ kho | R_WH_KEEPER · Thủ kho | HCM / HN |
| nvk.a / nvk.b | KHO-A / KHO-B | Nhân viên kho | R_WH_STAFF · Nhân viên kho | HCM / HN |

Assign admin to a unit (for example CTY) so that documents admin creates, if any, do not end up with *No organization unit* (section 3.1). Heads of unit: see section 7.4. CTY, KD-T1, KD-T2 and KHO have no head.

### B.2 Contract and PR permission matrix

Enough to recreate the sample contract and PR configuration. "—" means not granted.

| Permission | R_SALES | R_PM | R_SALES_HEAD | R_PM_HEAD | R_PURCHASING | R_PURCHASING_HEAD, R_COO, R_WH_KEEPER, R_WH_STAFF |
|---|---|---|---|---|---|---|
| `SALES_CONTRACT.VIEW` | Created by me, Owned by me | Owned by me | My organization units and descendants | — | — | — |
| `SALES_CONTRACT.CREATE` | Created by me, Owned by me | — | — | — | — | — |
| `SALES_CONTRACT.ASSIGN_PM` | Created by me, Owned by me | — | — | — | — | — |
| `PR.VIEW` | Created by me, Owned by me, Assigned to me | Created by me, Owned by me, Assigned to me | Assigned to me, My organization units and descendants | Assigned to me, My organization units and descendants | All data | — |
| `PR.CREATE` | Created by me, Owned by me | Created by me, Owned by me | — | — | — | — |
| `PR.APPROVE` | — | — | Assigned to me | Assigned to me | — | — |
| `PR.RECEIVE` | — | — | — | — | Assigned to me | — |
| `PR.DOSSIER_MANAGE` | Created by me, Owned by me | Created by me, Owned by me | — | — | Assigned to me | — |
| `PR.REASSIGN` | — | — | — | — | — | — |

- **ADMIN** is the system role. It holds every permission with the widest scope each permission supports and is not configured. In the sample company, only ADMIN holds `PR.REASSIGN`.
- Master data related to contracts: R_SALES has `CUSTOMER.VIEW`, `CUSTOMER.CREATE`, `CUSTOMER.UPDATE`; R_PM and R_SALES_HEAD have `CUSTOMER.VIEW`. Every business role has `PRODUCT.VIEW` and `WAREHOUSE.VIEW`.
- Purchasing (PO) and warehouse permissions (receipt requests, goods receipts, issue requests, goods issues, inventory) follow the authorization matrix approved by the business analyst and are outside this appendix. They have no data scope. **Warehouse documents and inventory** are also limited by granted warehouses; **POs are not limited by warehouse**.

## Appendix C. Current limitations

The following points are **current design**, not configuration errors. Administrators should tell users about them in advance:

1. **Warehouse documents have no data scope yet.** People granted a warehouse see **all** issue requests and goods issues in it, not only their own.
2. **The issue request approver** is chosen from everyone with the approval permission and the warehouse. The system does not yet restrict approvers by department, so the creator must choose their own department head.
3. **The projects department head cannot yet see contracts** created by sales. There is no contract scope dedicated to the projects department yet.
4. **Purchase orders have no data scope and are not limited by warehouse.** Everyone with `PO.VIEW` sees every PO.
5. **Goods allocation** means declaring details and serial numbers on goods receipts. The system does not manage storage locations.
6. **Head of unit** and **Direct manager** are for reference only and do not grant view or approval access.
