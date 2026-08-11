# Plan: ADMIN MASTER and Role-Based Access Control

Implement the `admin_master` role, configure the primary administrator account, and establish a multi-tier administrative hierarchy with robust security.

## Database Layer

- Update `app_role` enum to include `admin_master`.
- Add a unique index to `user_roles` to prevent duplicate `admin_master` assignments.
- Update RBAC functions:
    - `is_admin()`: Now includes `admin_master` or `admin`.
    - `is_admin_master()`: New function for exclusive master access.
    - `set_user_role()`: Master can manage all roles. Admins can only manage `teacher` and `student` roles and cannot demote or remove a master.
- Ensure RLS policies respect the new hierarchy.
- Migrate `luizlincon93@gmail.com` to `admin_master` if the user exists.

## Application Layer

- **Auth & Routing**:
    - Update `useAuth` to detect `admin_master`.
    - Implement navigation logic: `admin_master` and `admin` go to `/painel` (Admin view).
    - Protect routes with role-based guards (master vs. admin).
- **Users Management**:
    - Build/Update the Users list view for Admin Master.
    - Fields: Name, Email, Role, Status, Created At.
    - Actions: Change role, toggle status.
- **Admin Master Sidebar**:
    - Full access: Dashboard, Students, Enrollments, Classes, Teachers, Financial, Overdue, Plans, Graduation, Terminal, Users, Reports, Settings, My Account.

## Technical Details

- **Admin Bootstrap**: Ensure the existing activation mechanism remains safe and doesn't allow creating a second master if one exists.
- **Role Isolation**: Admin role will have limited permissions on critical settings and user management compared to Master.
- **Security**: All checks performed server-side via RLS and RPC functions. No hardcoded emails in frontend logic.

## Verification

- Test login for `luizlincon93@gmail.com` results in `admin_master`.
- Verify route accessibility for Master (Full) vs. Admin (Restricted) vs. Teacher/Student (Denied).
- Verify demotion/deletion of Master by Admin is blocked at the database level.
