-- ============================================================
-- MediCare Pro - Hospital Management System
-- Database Setup Script
-- File: database.sql
-- Run this in MySQL Workbench or phpMyAdmin or MySQL CLI
-- ============================================================

-- Step 1: Create and use database
CREATE DATABASE IF NOT EXISTS hospital
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE hospital;

-- ============================================================
-- TABLE 1: users (for login/authentication)
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100)    NOT NULL,
    email       VARCHAR(150)    NOT NULL UNIQUE,
    phone       VARCHAR(20)     NOT NULL,
    password    VARCHAR(64)     NOT NULL,        -- SHA-256 hash
    role        ENUM('patient', 'doctor', 'admin') NOT NULL DEFAULT 'patient',
    created_at  TIMESTAMP       DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP       DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ============================================================
-- TABLE 2: patients
-- ============================================================
CREATE TABLE IF NOT EXISTS patients (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    name                VARCHAR(100)    NOT NULL,
    age                 INT             NOT NULL CHECK (age >= 0 AND age <= 150),
    gender              ENUM('Male', 'Female', 'Other') NOT NULL,
    phone               VARCHAR(20)     NOT NULL,
    email               VARCHAR(150),
    blood_group         VARCHAR(5),
    address             TEXT,
    medical_history     TEXT,
    emergency_contact   VARCHAR(20),
    created_at          TIMESTAMP       DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP       DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ============================================================
-- TABLE 3: doctors
-- ============================================================
CREATE TABLE IF NOT EXISTS doctors (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    name            VARCHAR(100)    NOT NULL,
    specialization  VARCHAR(100)    NOT NULL,
    phone           VARCHAR(20)     NOT NULL,
    email           VARCHAR(150)    NOT NULL UNIQUE,
    experience      INT             DEFAULT 0,
    qualification   VARCHAR(150),
    available_days  VARCHAR(200),
    created_at      TIMESTAMP       DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP       DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ============================================================
-- TABLE 4: appointments
-- ============================================================
CREATE TABLE IF NOT EXISTS appointments (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    patient_id          INT             NOT NULL,
    doctor_id           INT             NOT NULL,
    appointment_date    DATE            NOT NULL,
    appointment_time    TIME,
    reason              TEXT,
    status              ENUM('initiated', 'in-process', 'approved', 'cancelled')
                        NOT NULL DEFAULT 'initiated',
    notes               TEXT,
    created_at          TIMESTAMP       DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP       DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
    FOREIGN KEY (doctor_id)  REFERENCES doctors(id)  ON DELETE CASCADE
);

-- ============================================================
-- TABLE 5: notifications
-- ============================================================
CREATE TABLE IF NOT EXISTS notifications (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    message         TEXT            NOT NULL,
    appointment_id  INT,
    is_read         TINYINT(1)      DEFAULT 0,
    created_at      TIMESTAMP       DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE SET NULL
);

-- ============================================================
-- INDEXES for performance
-- ============================================================
CREATE INDEX idx_appointments_status       ON appointments(status);
CREATE INDEX idx_appointments_patient      ON appointments(patient_id);
CREATE INDEX idx_appointments_doctor       ON appointments(doctor_id);
CREATE INDEX idx_appointments_date         ON appointments(appointment_date);
CREATE INDEX idx_patients_phone            ON patients(phone);
CREATE INDEX idx_users_email               ON users(email);

-- ============================================================
-- SAMPLE DATA (Optional - for testing)
-- ============================================================

-- Default admin user (password: admin123)
-- SHA256 of "admin123" = 240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9
INSERT INTO users (name, email, phone, password, role) VALUES
('Admin User', 'admin@medicare.com', '9999999999',
 '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9', 'admin');

-- Sample Doctors
INSERT INTO doctors (name, specialization, phone, email, experience, qualification, available_days) VALUES
('Rajesh Kumar',    'Cardiologist',       '9876543210', 'rajesh@medicare.com',  15, 'MBBS, MD',    'Mon-Fri 9AM-5PM'),
('Priya Sharma',    'Dermatologist',      '9876543211', 'priya@medicare.com',   8,  'MBBS, DVD',   'Mon-Sat 10AM-4PM'),
('Amit Verma',      'Orthopedic Surgeon', '9876543212', 'amit@medicare.com',    12, 'MBBS, MS',    'Tue-Sat 11AM-6PM'),
('Sunita Rao',      'Pediatrician',       '9876543213', 'sunita@medicare.com',  10, 'MBBS, DCH',   'Mon-Fri 8AM-2PM'),
('Vikram Singh',    'Neurologist',        '9876543214', 'vikram@medicare.com',  18, 'MBBS, DM',    'Mon-Wed-Fri 9AM-1PM');

-- Sample Patients
INSERT INTO patients (name, age, gender, phone, email, blood_group, address, medical_history, emergency_contact) VALUES
('Ramesh Gupta',    45, 'Male',   '9111111111', 'ramesh@email.com', 'O+',  'Delhi',   'Hypertension',   '9111111112'),
('Sunita Patel',    32, 'Female', '9111111113', 'sunita@email.com', 'B+',  'Mumbai',  'Diabetes',       '9111111114'),
('Arjun Mehta',     28, 'Male',   '9111111115', 'arjun@email.com',  'A-',  'Pune',    'None',           '9111111116'),
('Kavita Singh',    55, 'Female', '9111111117', 'kavita@email.com', 'AB+', 'Chennai', 'Thyroid',        '9111111118');

-- Sample Appointments
INSERT INTO appointments (patient_id, doctor_id, appointment_date, appointment_time, reason, status) VALUES
(1, 1, DATE_ADD(CURDATE(), INTERVAL 1 DAY), '10:00:00', 'Chest pain and breathlessness',   'initiated'),
(2, 2, DATE_ADD(CURDATE(), INTERVAL 2 DAY), '11:30:00', 'Skin rash and itching',           'approved'),
(3, 3, DATE_ADD(CURDATE(), INTERVAL 3 DAY), '14:00:00', 'Knee pain and swelling',          'in-process'),
(4, 4, CURDATE(),                            '09:00:00', 'Child fever and cold',            'cancelled');

-- ============================================================
-- VERIFICATION QUERIES
-- ============================================================
SELECT '=== TABLES CREATED ===' AS '';
SHOW TABLES;

SELECT '=== USERS ===' AS '';
SELECT id, name, email, role FROM users;

SELECT '=== DOCTORS ===' AS '';
SELECT id, name, specialization, experience FROM doctors;

SELECT '=== PATIENTS ===' AS '';
SELECT id, name, age, gender, phone FROM patients;

SELECT '=== APPOINTMENTS ===' AS '';
SELECT a.id, p.name AS patient, d.name AS doctor, a.appointment_date, a.status
FROM appointments a
JOIN patients p ON a.patient_id = p.id
JOIN doctors d ON a.doctor_id = d.id;

SELECT '=== DATABASE SETUP COMPLETE! ===' AS '';
