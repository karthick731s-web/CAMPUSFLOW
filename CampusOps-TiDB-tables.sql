-- CampusOps | TiDB Cloud (MySQL-compatible). Select your empty database first.
-- Run SELECT DATABASE(); separately to confirm the target before running this script.
-- No data import. Existing tables are skipped, not upgraded.

-- CampusFlow : Smart College Student Request & Approval Management System (MySQL 8+)

CREATE TABLE IF NOT EXISTS roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE            -- seed: STUDENT, FACULTY, HOD, ADMIN
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- NEW: departments. The HOD is the user with role HOD in that department (no circular FK needed).
CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  code VARCHAR(10) NOT NULL UNIQUE,           -- CSE, ECE, MECH ...
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role_id INT NOT NULL,
  department_id INT NULL,                     -- NEW
  class_advisor_id INT NULL,                  -- Assigned Class Advisor (set for students)
  register_no VARCHAR(30) NULL UNIQUE,        -- NEW (students)
  `year` TINYINT NULL,                          -- NEW (students: 1-4)
  section VARCHAR(5) NULL,                    -- NEW (students)
  phone VARCHAR(20) NULL,                     -- NEW
  designation VARCHAR(100) NULL,              -- e.g. Assistant Professor, Accounts Officer
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_dept (department_id),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id),
  CONSTRAINT fk_users_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  CONSTRAINT fk_users_advisor FOREIGN KEY (class_advisor_id) REFERENCES users(id) ON DELETE SET NULL
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_types (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(30) NOT NULL UNIQUE,           -- OD, LEAVE, EVENT, FEE, GENERAL
  number_prefix VARCHAR(5) NOT NULL,          -- NEW: OD, LR, EP, FC, GR (request no = prefix + 1000 + id)
  description VARCHAR(255) NULL,
  requires_dates TINYINT(1) NOT NULL DEFAULT 0,       -- Leave and OD
  requires_attachment TINYINT(1) NOT NULL DEFAULT 0,  -- NEW (Medical leave is checked in code)
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workflows (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_type_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  description VARCHAR(255) NULL,
  `priority` INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  current_version_id INT NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_wf_type FOREIGN KEY (request_type_id) REFERENCES request_types(id),
  CONSTRAINT fk_wf_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Every edit of a workflow creates a NEW immutable version. Requests pin the version they were submitted with.
CREATE TABLE IF NOT EXISTS workflow_versions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workflow_id INT NOT NULL,
  version_no INT NOT NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wf_version (workflow_id, version_no),
  CONSTRAINT fk_wfv_wf FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE,
  CONSTRAINT fk_wfv_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- All conditions of a version are AND-ed (field: days). No conditions = workflow applies to every request of the type.
CREATE TABLE IF NOT EXISTS workflow_conditions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  version_id INT NOT NULL,
  `field` ENUM('days') NOT NULL,
  `operator` ENUM('eq','gt','gte','lt','lte','between') NOT NULL,
  `value` DECIMAL(14,2) NOT NULL,
  value2 DECIMAL(14,2) NULL,
  CONSTRAINT fk_wfc_version FOREIGN KEY (version_id) REFERENCES workflow_versions(id) ON DELETE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workflow_steps (
  id INT AUTO_INCREMENT PRIMARY KEY,
  version_id INT NOT NULL,
  step_order INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  -- Approver resolution: specific user, role, student's Class Advisor, or department's HOD
  approver_type ENUM('USER','ROLE','CLASS_ADVISOR','HOD') NOT NULL,
  approver_user_id INT NULL,
  approver_role_id INT NULL,
  escalation_hours DECIMAL(6,2) NULL,
  escalate_to_user_id INT NULL,
  UNIQUE KEY uq_step_order (version_id, step_order),
  CONSTRAINT fk_wfs_version FOREIGN KEY (version_id) REFERENCES workflow_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_wfs_user FOREIGN KEY (approver_user_id) REFERENCES users(id),
  CONSTRAINT fk_wfs_role FOREIGN KEY (approver_role_id) REFERENCES roles(id),
  CONSTRAINT fk_wfs_esc FOREIGN KEY (escalate_to_user_id) REFERENCES users(id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_no VARCHAR(20) NULL UNIQUE,         -- e.g. LR1024
  request_type_id INT NOT NULL,
  requester_id INT NOT NULL,
  department_id INT NULL,                     -- NEW: copied from the student, used for HOD scoping
  title VARCHAR(200) NOT NULL,
  description TEXT NULL,
  details JSON NULL,                          -- NEW: category-specific fields (event name, leave type, venue ...)
  start_date DATE NULL,                       -- leave/OD from date
  end_date DATE NULL,                         -- leave/OD to date
  `days` INT NULL,
  -- Request lifecycle statuses
  status ENUM('DRAFT','SUBMITTED','PENDING','UNDER_REVIEW','APPROVED','REJECTED','RETURNED','COMPLETED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
  workflow_id INT NULL,
  workflow_version_id INT NULL,
  current_cycle INT NOT NULL DEFAULT 0,
  current_step_order INT NULL,
  submitted_at DATETIME NULL,
  completed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_req_status (status),
  INDEX idx_req_requester (requester_id),
  INDEX idx_req_dept (department_id),
  INDEX idx_req_type_date (request_type_id, created_at),
  CONSTRAINT fk_req_type FOREIGN KEY (request_type_id) REFERENCES request_types(id),
  CONSTRAINT fk_req_user FOREIGN KEY (requester_id) REFERENCES users(id),
  CONSTRAINT fk_req_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  CONSTRAINT fk_req_wf FOREIGN KEY (workflow_id) REFERENCES workflows(id),
  CONSTRAINT fk_req_wfv FOREIGN KEY (workflow_version_id) REFERENCES workflow_versions(id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NULL,
  `size` INT NOT NULL,
  uploaded_by INT NOT NULL,
  verified TINYINT(1) NOT NULL DEFAULT 0,     -- NEW: document verification by approver
  verified_by INT NULL,                       -- NEW
  verified_at DATETIME NULL,                  -- NEW
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_att_req FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_att_user FOREIGN KEY (uploaded_by) REFERENCES users(id),
  CONSTRAINT fk_att_verifier FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- One row per step per approval cycle. UNIQUE(request, cycle, step) makes duplicates impossible.
CREATE TABLE IF NOT EXISTS approval_instances (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  cycle_no INT NOT NULL,
  step_id INT NOT NULL,
  step_order INT NOT NULL,
  step_name VARCHAR(100) NOT NULL,
  assigned_user_id INT NULL,
  assigned_role_id INT NULL,
  -- Instance status values
  status ENUM('WAITING','PENDING','APPROVED','REJECTED','RETURNED','SKIPPED','CANCELLED') NOT NULL DEFAULT 'WAITING',
  due_at DATETIME NULL,
  escalated TINYINT(1) NOT NULL DEFAULT 0,
  escalated_at DATETIME NULL,
  acted_by INT NULL,
  acted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_instance (request_id, cycle_no, step_order),
  INDEX idx_inst_assignee (assigned_user_id, status),
  INDEX idx_inst_due (status, due_at),
  CONSTRAINT fk_ai_req FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_ai_step FOREIGN KEY (step_id) REFERENCES workflow_steps(id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS approval_actions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  approval_instance_id INT NULL,
  cycle_no INT NOT NULL,
  actor_id INT NULL,
  -- Audit/history action values
  `action` ENUM('SUBMITTED','APPROVED','REJECTED','RETURNED','CANCELLED','ESCALATED','SKIPPED','COMPLETED') NOT NULL,
  comments TEXT NULL,                         -- approver remarks
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_act_request (request_id),
  INDEX idx_act_actor (actor_id),
  CONSTRAINT fk_aa_req FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_aa_inst FOREIGN KEY (approval_instance_id) REFERENCES approval_instances(id) ON DELETE SET NULL,
  CONSTRAINT fk_aa_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  request_id INT NULL,
  message VARCHAR(255) NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user (user_id, is_read),
  CONSTRAINT fk_n_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_n_req FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  `action` VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id INT NULL,
  details JSON NULL,
  ip_address VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_entity (entity_type, entity_id),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Expected: 14 CampusOps tables and 28 foreign keys.
SELECT DATABASE() AS selected_database, COUNT(*) AS campusops_tables
FROM information_schema.tables
WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
AND table_name IN ('roles', 'departments', 'users', 'request_types', 'workflows', 'workflow_versions', 'workflow_conditions', 'workflow_steps', 'requests', 'request_attachments', 'approval_instances', 'approval_actions', 'notifications', 'audit_logs');

SELECT COUNT(*) AS campusops_foreign_keys
FROM information_schema.table_constraints
WHERE constraint_schema = DATABASE() AND constraint_type = 'FOREIGN KEY'
AND table_name IN ('roles', 'departments', 'users', 'request_types', 'workflows', 'workflow_versions', 'workflow_conditions', 'workflow_steps', 'requests', 'request_attachments', 'approval_instances', 'approval_actions', 'notifications', 'audit_logs');
