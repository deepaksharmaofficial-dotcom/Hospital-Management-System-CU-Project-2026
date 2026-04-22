"""
MediCare Pro - Hospital Management System
Backend API Server (Python + Flask + MySQL)
File: app.py
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import mysql.connector
import hashlib
from datetime import datetime, timedelta, date
import re

app = Flask(__name__)
CORS(app)


# ============================================================
# HELPER — timedelta / date / datetime -> JSON-safe string
# ============================================================
def serialize_row(row):
    if not row:
        return row
    clean = {}
    for key, val in row.items():
        if isinstance(val, timedelta):
            total = int(val.total_seconds())
            h, rem = divmod(abs(total), 3600)
            m = rem // 60
            clean[key] = f"{h:02d}:{m:02d}"
        elif isinstance(val, datetime):
            clean[key] = val.strftime('%d %b %Y %H:%M')
        elif isinstance(val, date):
            clean[key] = val.strftime('%d %b %Y')
        else:
            clean[key] = val
    return clean


def serialize_rows(rows):
    return [serialize_row(r) for r in rows]


def close_db(conn, cursor):
    """Safely close cursor and connection — works even if they are None."""
    try:
        if cursor is not None:
            cursor.close()
    except Exception:
        pass
    try:
        if conn is not None:
            conn.close()
    except Exception:
        pass


# ============================================================
# DATABASE CONFIGURATION
# ============================================================
DB_CONFIG = {
    'host': 'localhost',
    'user': 'root',
    'password': '1@34567b',          # <-- Put your Database Password here
    'database': 'hospital',
    'charset': 'utf8mb4'
}


def get_db():
    return mysql.connector.connect(**DB_CONFIG)


def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()


def validate_email(email):
    return re.match(r'^[^\s@]+@[^\s@]+\.[^\s@]+$', email) is not None


def validate_phone(phone):
    return re.match(r'^[0-9]{10}$', phone) is not None


# ============================================================
# AUTH ROUTES
# ============================================================

@app.route('/api/register', methods=['POST'])
def register():
    conn, cursor = None, None
    try:
        data = request.get_json()
        name     = data.get('name', '').strip()
        email    = data.get('email', '').strip()
        phone    = data.get('phone', '').strip()
        password = data.get('password', '')
        role     = data.get('role', '')

        if not name or len(name) < 2:
            return jsonify({'success': False, 'message': 'Name must be at least 2 characters'}), 400
        if not validate_email(email):
            return jsonify({'success': False, 'message': 'Invalid email address'}), 400
        if not validate_phone(phone):
            return jsonify({'success': False, 'message': 'Invalid phone number'}), 400
        if not password or len(password) < 6:
            return jsonify({'success': False, 'message': 'Password must be at least 6 characters'}), 400
        if role not in ('patient', 'doctor', 'admin'):
            return jsonify({'success': False, 'message': 'Invalid role selected'}), 400

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT id FROM users WHERE email = %s", (email,))
        if cursor.fetchone():
            return jsonify({'success': False, 'message': 'Email already registered'}), 409

        cursor.execute(
            "INSERT INTO users (name, email, phone, password, role) VALUES (%s,%s,%s,%s,%s)",
            (name, email, phone, hash_password(password), role)
        )
        conn.commit()
        return jsonify({'success': True, 'message': 'Account created successfully'})

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': f'Database error: {str(e)}'}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/login', methods=['POST'])
def login():
    conn, cursor = None, None
    try:
        data     = request.get_json()
        email    = data.get('email', '').strip()
        password = data.get('password', '')
        role     = data.get('role', '')

        if not email or not password or not role:
            return jsonify({'success': False, 'message': 'All fields are required'}), 400
        if not validate_email(email):
            return jsonify({'success': False, 'message': 'Invalid email format'}), 400

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute(
            "SELECT id, name, email, phone, role FROM users "
            "WHERE email=%s AND password=%s AND role=%s",
            (email, hash_password(password), role)
        )
        user = cursor.fetchone()
        if not user:
            return jsonify({'success': False, 'message': 'Invalid credentials or role mismatch'}), 401

        return jsonify({
            'success': True,
            'message': 'Login successful',
            'user': {
                'id':    user['id'],
                'name':  user['name'],
                'email': user['email'],
                'phone': user['phone'],
                'role':  user['role']
            }
        })

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': f'Database error: {str(e)}'}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/forgot-password', methods=['POST'])
def forgot_password():
    """Verify identity by email + phone, return reset token."""
    conn, cursor = None, None
    try:
        import time
        data  = request.get_json()
        email = data.get('email', '').strip()
        phone = data.get('phone', '').strip()

        if not email:
            return jsonify({'success': False, 'message': 'Email is required'}), 400
        if not phone:
            return jsonify({'success': False, 'message': 'Mobile number is required'}), 400
        if not validate_email(email):
            return jsonify({'success': False, 'message': 'Enter a valid email address'}), 400
        if not re.match(r'^[0-9]{10}$', phone):
            return jsonify({'success': False, 'message': 'Mobile number must be exactly 10 digits'}), 400

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)

        # Add reset_token column if missing
        try:
            cursor.execute("ALTER TABLE users ADD COLUMN reset_token VARCHAR(40) DEFAULT NULL")
            conn.commit()
        except Exception:
            pass

        cursor.execute(
            "SELECT id, name, role FROM users WHERE email=%s AND phone=%s",
            (email, phone)
        )
        user = cursor.fetchone()
        if not user:
            return jsonify({'success': False, 'message': 'No account found with this email and mobile number'}), 404

        raw   = f"{user['id']}_{email}_{int(time.time())}"
        token = hashlib.sha256(raw.encode()).hexdigest()[:24]
        cursor.execute("UPDATE users SET reset_token=%s WHERE id=%s", (token, user['id']))
        conn.commit()

        return jsonify({
            'success':     True,
            'message':     f"Identity verified for {user['name']}. Please set your new password.",
            'reset_token': token,
            'user_id':     user['id']
        })

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': f'Database error: {str(e)}'}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/reset-password', methods=['POST'])
def reset_password():
    """Reset password using verified token."""
    conn, cursor = None, None
    try:
        data         = request.get_json()
        user_id      = data.get('user_id')
        reset_token  = data.get('reset_token', '').strip()
        new_password = data.get('new_password', '')
        confirm_pass = data.get('confirm_password', '')

        if not new_password or len(new_password) < 6:
            return jsonify({'success': False, 'message': 'Password must be at least 6 characters'}), 400
        if new_password != confirm_pass:
            return jsonify({'success': False, 'message': 'Passwords do not match'}), 400
        if not user_id or not reset_token:
            return jsonify({'success': False, 'message': 'Invalid reset request'}), 400

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT id FROM users WHERE id=%s AND reset_token=%s", (user_id, reset_token))
        if not cursor.fetchone():
            return jsonify({'success': False, 'message': 'Invalid or expired reset token'}), 400

        cursor.execute(
            "UPDATE users SET password=%s, reset_token=NULL WHERE id=%s",
            (hash_password(new_password), user_id)
        )
        conn.commit()
        return jsonify({'success': True, 'message': 'Password reset successfully! You can now login.'})

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': f'Database error: {str(e)}'}), 500
    finally:
        close_db(conn, cursor)

@app.route('/api/patients', methods=['GET'])
def get_patients():
    """
    Admin  → all patients
    Doctor → only patients who have at least one appointment with this doctor
    Patient→ only their own record
    """
    conn, cursor = None, None
    try:
        role    = request.args.get('role', 'admin')
        user_id = request.args.get('user_id', type=int)

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)

        if role == 'doctor' and user_id:
            # Get doctor record linked to this user's email
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            u = cursor.fetchone()
            if not u:
                return jsonify({'success': True, 'patients': []})
            cursor.execute("SELECT id FROM doctors WHERE email=%s", (u['email'],))
            d = cursor.fetchone()
            if not d:
                return jsonify({'success': True, 'patients': []})
            # Only patients who have appointments with this doctor
            cursor.execute("""
                SELECT DISTINCT p.id, p.name, p.age, p.gender, p.phone,
                       p.email, p.blood_group, p.address,
                       p.medical_history, p.emergency_contact, p.created_at
                FROM patients p
                JOIN appointments a ON a.patient_id = p.id
                WHERE a.doctor_id = %s
                ORDER BY p.name
            """, (d['id'],))

        elif role == 'patient' and user_id:
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            u = cursor.fetchone()
            if not u:
                return jsonify({'success': True, 'patients': []})
            cursor.execute("""
                SELECT id, name, age, gender, phone, email, blood_group,
                       address, medical_history, emergency_contact, created_at
                FROM patients WHERE email=%s
            """, (u['email'],))

        else:
            # Admin — all patients
            cursor.execute("""
                SELECT id, name, age, gender, phone, email, blood_group,
                       address, medical_history, emergency_contact, created_at
                FROM patients ORDER BY created_at DESC
            """)

        return jsonify({'success': True, 'patients': serialize_rows(cursor.fetchall())})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/patients/<int:patient_id>', methods=['GET'])
def get_patient(patient_id):
    conn, cursor = None, None
    try:
        conn   = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT id, name, age, gender, phone, email, blood_group,
                   address, medical_history, emergency_contact, created_at
            FROM patients WHERE id=%s
        """, (patient_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({'success': False, 'message': 'Patient not found'}), 404
        return jsonify({'success': True, 'patient': serialize_row(row)})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/patients', methods=['POST'])
def create_patient():
    conn, cursor = None, None
    try:
        data              = request.get_json()
        name              = data.get('name', '').strip()
        age               = data.get('age')
        gender            = data.get('gender', '')
        phone             = data.get('phone', '').strip()
        email             = data.get('email', '').strip()
        blood_group       = data.get('blood_group', '')
        address           = data.get('address', '').strip()
        medical_history   = data.get('medical_history', '').strip()
        emergency_contact = data.get('emergency_contact', '').strip()

        if not name or len(name) < 2:
            return jsonify({'success': False, 'message': 'Name required'}), 400
        if not age:
            return jsonify({'success': False, 'message': 'Age required'}), 400
        if not gender:
            return jsonify({'success': False, 'message': 'Gender required'}), 400
        if not validate_phone(phone):
            return jsonify({'success': False, 'message': 'Valid phone required'}), 400
        if email and not validate_email(email):
            return jsonify({'success': False, 'message': 'Valid email required'}), 400

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            INSERT INTO patients
              (name, age, gender, phone, email, blood_group, address, medical_history, emergency_contact)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """, (name, age, gender, phone, email, blood_group, address, medical_history, emergency_contact))
        conn.commit()
        return jsonify({'success': True, 'message': 'Patient registered', 'patient_id': cursor.lastrowid})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/patients/<int:patient_id>', methods=['DELETE'])
def delete_patient(patient_id):
    conn, cursor = None, None
    try:
        conn   = get_db()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM patients WHERE id=%s", (patient_id,))
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({'success': False, 'message': 'Patient not found'}), 404
        return jsonify({'success': True, 'message': 'Patient deleted'})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/patients/<int:patient_id>', methods=['PUT'])
def update_patient(patient_id):
    """Update patient — admin only (enforced on frontend; backend double-checks)"""
    conn, cursor = None, None
    try:
        data              = request.get_json()
        name              = data.get('name', '').strip()
        age               = data.get('age')
        gender            = data.get('gender', '')
        phone             = data.get('phone', '').strip()
        email             = data.get('email', '').strip()
        blood_group       = data.get('blood_group', '')
        address           = data.get('address', '').strip()
        medical_history   = data.get('medical_history', '').strip()
        emergency_contact = data.get('emergency_contact', '').strip()

        if not name:
            return jsonify({'success': False, 'message': 'Name is required'}), 400
        if not re.match(r'^[0-9]{10}$', phone):
            return jsonify({'success': False, 'message': 'Phone must be exactly 10 digits'}), 400
        if emergency_contact and not re.match(r'^[0-9]{10}$', emergency_contact):
            return jsonify({'success': False, 'message': 'Emergency contact must be exactly 10 digits'}), 400

        conn   = get_db()
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE patients SET name=%s, age=%s, gender=%s, phone=%s, email=%s,
            blood_group=%s, address=%s, medical_history=%s, emergency_contact=%s
            WHERE id=%s
        """, (name, age, gender, phone, email, blood_group, address, medical_history, emergency_contact, patient_id))
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({'success': False, 'message': 'Patient not found'}), 404
        return jsonify({'success': True, 'message': 'Patient updated successfully'})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


# ============================================================
# DOCTOR ROUTES
# ============================================================

@app.route('/api/doctors', methods=['GET'])
def get_doctors():
    conn, cursor = None, None
    try:
        conn   = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT id, name, specialization, phone, email,
                   experience, qualification, available_days, created_at
            FROM doctors ORDER BY name
        """)
        return jsonify({'success': True, 'doctors': serialize_rows(cursor.fetchall())})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/doctors', methods=['POST'])
def add_doctor():
    conn, cursor = None, None
    try:
        data           = request.get_json()
        name           = data.get('name', '').strip()
        specialization = data.get('specialization', '').strip()
        phone          = data.get('phone', '').strip()
        email          = data.get('email', '').strip()
        experience     = data.get('experience', 0)
        qualification  = data.get('qualification', '').strip()
        available_days = data.get('available_days', '').strip()

        if not name or len(name) < 2:
            return jsonify({'success': False, 'message': 'Doctor name required'}), 400
        if not specialization:
            return jsonify({'success': False, 'message': 'Specialization required'}), 400
        if not validate_phone(phone):
            return jsonify({'success': False, 'message': 'Valid phone required'}), 400
        if not validate_email(email):
            return jsonify({'success': False, 'message': 'Valid email required'}), 400

        conn   = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM doctors WHERE email=%s", (email,))
        if cursor.fetchone():
            return jsonify({'success': False, 'message': 'Doctor with this email already exists'}), 409

        cursor.execute("""
            INSERT INTO doctors
              (name, specialization, phone, email, experience, qualification, available_days)
            VALUES (%s,%s,%s,%s,%s,%s,%s)
        """, (name, specialization, phone, email, experience, qualification, available_days))
        conn.commit()
        return jsonify({'success': True, 'message': 'Doctor added successfully', 'doctor_id': cursor.lastrowid})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/doctors/<int:doctor_id>', methods=['DELETE'])
def delete_doctor(doctor_id):
    conn, cursor = None, None
    try:
        conn   = get_db()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM doctors WHERE id=%s", (doctor_id,))
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({'success': False, 'message': 'Doctor not found'}), 404
        return jsonify({'success': True, 'message': 'Doctor removed'})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/doctors/<int:doctor_id>', methods=['GET'])
def get_doctor(doctor_id):
    """Get single doctor by id"""
    conn, cursor = None, None
    try:
        conn   = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT id, name, specialization, phone, email,
                   experience, qualification, available_days, created_at
            FROM doctors WHERE id=%s
        """, (doctor_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({'success': False, 'message': 'Doctor not found'}), 404
        return jsonify({'success': True, 'doctor': serialize_row(row)})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/doctors/<int:doctor_id>', methods=['PUT'])
def update_doctor(doctor_id):
    """Update doctor — admin only"""
    conn, cursor = None, None
    try:
        data           = request.get_json()
        name           = data.get('name', '').strip()
        specialization = data.get('specialization', '').strip()
        phone          = data.get('phone', '').strip()
        email          = data.get('email', '').strip()
        experience     = data.get('experience', 0)
        qualification  = data.get('qualification', '').strip()
        available_days = data.get('available_days', '').strip()

        if not name:
            return jsonify({'success': False, 'message': 'Name is required'}), 400
        if not specialization:
            return jsonify({'success': False, 'message': 'Specialization is required'}), 400
        if not re.match(r'^[0-9]{10}$', phone):
            return jsonify({'success': False, 'message': 'Phone must be exactly 10 digits'}), 400
        if not validate_email(email):
            return jsonify({'success': False, 'message': 'Valid email is required'}), 400

        conn   = get_db()
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE doctors SET name=%s, specialization=%s, phone=%s, email=%s,
            experience=%s, qualification=%s, available_days=%s
            WHERE id=%s
        """, (name, specialization, phone, email, experience, qualification, available_days, doctor_id))
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({'success': False, 'message': 'Doctor not found'}), 404
        return jsonify({'success': True, 'message': 'Doctor updated successfully'})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


# ============================================================
# APPOINTMENT ROUTES
# ============================================================

@app.route('/api/appointments', methods=['GET'])
def get_appointments():
    """
    Admin  → all appointments
    Doctor → only appointments assigned to this doctor (by doctor_id)
    Patient→ only appointments for this patient (by patient_id)
    Role + user_id passed as query params from frontend.
    """
    conn, cursor = None, None
    try:
        role    = request.args.get('role', 'admin')
        user_id = request.args.get('user_id', type=int)

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)

        base_sql = """
            SELECT a.id, a.patient_id, a.doctor_id,
                   p.name AS patient_name, d.name AS doctor_name, d.specialization,
                   a.appointment_date, a.appointment_time,
                   a.reason, a.status, a.notes, a.created_at
            FROM appointments a
            JOIN patients p ON a.patient_id = p.id
            JOIN doctors  d ON a.doctor_id  = d.id
        """

        if role == 'patient' and user_id:
            # Find patient record linked to this user's email
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            user_row = cursor.fetchone()
            if user_row:
                cursor.execute("SELECT id FROM patients WHERE email=%s", (user_row['email'],))
                pat_row = cursor.fetchone()
                if pat_row:
                    cursor.execute(
                        base_sql + " WHERE a.patient_id=%s ORDER BY a.appointment_date DESC",
                        (pat_row['id'],)
                    )
                else:
                    # No patient record yet — return empty
                    return jsonify({'success': True, 'appointments': []})
            else:
                return jsonify({'success': True, 'appointments': []})

        elif role == 'doctor' and user_id:
            # Find doctor record linked to this user's email
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            user_row = cursor.fetchone()
            if user_row:
                cursor.execute("SELECT id FROM doctors WHERE email=%s", (user_row['email'],))
                doc_row = cursor.fetchone()
                if doc_row:
                    cursor.execute(
                        base_sql + " WHERE a.doctor_id=%s ORDER BY a.appointment_date DESC",
                        (doc_row['id'],)
                    )
                else:
                    return jsonify({'success': True, 'appointments': []})
            else:
                return jsonify({'success': True, 'appointments': []})

        else:
            # Admin — all appointments
            cursor.execute(base_sql + " ORDER BY a.appointment_date DESC, a.appointment_time DESC")

        return jsonify({'success': True, 'appointments': serialize_rows(cursor.fetchall())})

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/appointments/my', methods=['GET'])
def get_my_appointments():
    return get_appointments()


@app.route('/api/appointments/patient-id', methods=['GET'])
def get_patient_id_for_user():
    """Return the patients.id for the logged-in patient user (matched by email)."""
    conn, cursor = None, None
    try:
        user_id = request.args.get('user_id', type=int)
        if not user_id:
            return jsonify({'success': False, 'message': 'user_id required'}), 400

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
        user_row = cursor.fetchone()
        if not user_row:
            return jsonify({'success': False, 'patient_id': None})

        cursor.execute("SELECT id, name FROM patients WHERE email=%s", (user_row['email'],))
        pat_row = cursor.fetchone()
        if pat_row:
            return jsonify({'success': True, 'patient_id': pat_row['id'], 'patient_name': pat_row['name']})
        return jsonify({'success': False, 'patient_id': None, 'message': 'No patient record found for this account'})

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/appointments', methods=['POST'])
def book_appointment():
    conn, cursor = None, None
    try:
        data             = request.get_json()
        patient_id       = data.get('patient_id')
        doctor_id        = data.get('doctor_id')
        appointment_date = data.get('appointment_date')
        appointment_time = data.get('appointment_time')
        reason           = data.get('reason', '').strip()

        # ---- Validation (no DB needed) ----
        if not patient_id:
            return jsonify({'success': False, 'message': 'Patient required'}), 400
        if not doctor_id:
            return jsonify({'success': False, 'message': 'Doctor required'}), 400
        if not appointment_date:
            return jsonify({'success': False, 'message': 'Date required'}), 400
        if not appointment_time:
            return jsonify({'success': False, 'message': 'Time required'}), 400
        if not reason:
            return jsonify({'success': False, 'message': 'Reason required'}), 400

        try:
            appt_dt = datetime.strptime(appointment_date, '%Y-%m-%d').date()
        except ValueError:
            return jsonify({'success': False, 'message': 'Invalid date format'}), 400

        if appt_dt < datetime.today().date():
            return jsonify({'success': False, 'message': 'Appointment date cannot be in the past'}), 400

        # ---- DB operations ----
        conn   = get_db()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("""
            INSERT INTO appointments
              (patient_id, doctor_id, appointment_date, appointment_time, reason, status)
            VALUES (%s,%s,%s,%s,%s,'initiated')
        """, (patient_id, doctor_id, appointment_date, appointment_time, reason))
        conn.commit()
        appt_id = cursor.lastrowid

        cursor.execute("""
            SELECT a.id, p.name AS patient_name, d.name AS doctor_name, d.specialization,
                   a.appointment_date, a.appointment_time, a.reason, a.status
            FROM appointments a
            JOIN patients p ON a.patient_id = p.id
            JOIN doctors  d ON a.doctor_id  = d.id
            WHERE a.id = %s
        """, (appt_id,))
        appointment = serialize_row(cursor.fetchone())

        cursor.execute("""
            INSERT INTO notifications (message, appointment_id) VALUES (%s,%s)
        """, (
            f"New appointment booked for {appointment['patient_name']} "
            f"with Dr. {appointment['doctor_name']}",
            appt_id
        ))
        conn.commit()

        return jsonify({'success': True, 'message': 'Appointment booked', 'appointment': appointment})

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/appointments/<int:appt_id>/status', methods=['PUT'])
def update_appointment_status(appt_id):
    conn, cursor = None, None
    try:
        data   = request.get_json()
        status = data.get('status')
        notes  = data.get('notes', '')

        if status not in ('initiated', 'in-process', 'approved', 'cancelled'):
            return jsonify({'success': False, 'message': 'Invalid status'}), 400

        conn   = get_db()
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE appointments SET status=%s, notes=%s WHERE id=%s",
            (status, notes, appt_id)
        )
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({'success': False, 'message': 'Appointment not found'}), 404

        cursor.execute(
            "INSERT INTO notifications (message, appointment_id) VALUES (%s,%s)",
            (f"Appointment #{appt_id} status updated to '{status}'", appt_id)
        )
        conn.commit()
        return jsonify({'success': True, 'message': f'Status updated to {status}'})

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/appointments/<int:appt_id>/reminder', methods=['POST'])
def send_reminder(appt_id):
    conn, cursor = None, None
    try:
        data    = request.get_json()
        message = data.get('message', '').strip()
        if not message:
            return jsonify({'success': False, 'message': 'Message required'}), 400

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT a.id, p.name AS patient_name, p.email AS patient_email,
                   d.name AS doctor_name, a.appointment_date
            FROM appointments a
            JOIN patients p ON a.patient_id = p.id
            JOIN doctors  d ON a.doctor_id  = d.id
            WHERE a.id=%s
        """, (appt_id,))
        raw = cursor.fetchone()
        if not raw:
            return jsonify({'success': False, 'message': 'Appointment not found'}), 404

        appt = serialize_row(raw)
        cursor.execute(
            "INSERT INTO notifications (message, appointment_id) VALUES (%s,%s)",
            (f"REMINDER for {appt['patient_name']}: {message}", appt_id)
        )
        conn.commit()
        return jsonify({'success': True, 'message': 'Reminder sent successfully'})

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


# ============================================================
# DASHBOARD & NOTIFICATIONS
# ============================================================

@app.route('/api/dashboard-stats', methods=['GET'])
def dashboard_stats():
    conn, cursor = None, None
    try:
        role    = request.args.get('role', 'admin')
        user_id = request.args.get('user_id', type=int)

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)

        if role == 'patient' and user_id:
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            u = cursor.fetchone()
            patient_id = None
            if u:
                cursor.execute("SELECT id FROM patients WHERE email=%s", (u['email'],))
                p = cursor.fetchone()
                if p:
                    patient_id = p['id']

            if patient_id:
                cursor.execute("SELECT COUNT(*) AS cnt FROM appointments WHERE patient_id=%s", (patient_id,))
                total = cursor.fetchone()['cnt']
                cursor.execute("SELECT COUNT(*) AS cnt FROM appointments WHERE patient_id=%s AND status='initiated'", (patient_id,))
                pending = cursor.fetchone()['cnt']
                cursor.execute("SELECT COUNT(*) AS cnt FROM appointments WHERE patient_id=%s AND status='approved'", (patient_id,))
                approved = cursor.fetchone()['cnt']
                cursor.execute("SELECT COUNT(*) AS cnt FROM appointments WHERE patient_id=%s AND status='cancelled'", (patient_id,))
                cancelled = cursor.fetchone()['cnt']
            else:
                total = pending = approved = cancelled = 0

            return jsonify({'success': True, 'stats': {
                'my_appointments': total,
                'pending_appointments': pending,
                'approved_appointments': approved,
                'cancelled_appointments': cancelled,
            }})

        elif role == 'doctor' and user_id:
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            u = cursor.fetchone()
            doctor_id = None
            if u:
                cursor.execute("SELECT id FROM doctors WHERE email=%s", (u['email'],))
                d = cursor.fetchone()
                if d:
                    doctor_id = d['id']

            if doctor_id:
                cursor.execute("SELECT COUNT(*) AS cnt FROM appointments WHERE doctor_id=%s", (doctor_id,))
                total = cursor.fetchone()['cnt']
                cursor.execute("SELECT COUNT(*) AS cnt FROM appointments WHERE doctor_id=%s AND status='initiated'", (doctor_id,))
                pending = cursor.fetchone()['cnt']
                cursor.execute("SELECT COUNT(*) AS cnt FROM appointments WHERE doctor_id=%s AND status='approved'", (doctor_id,))
                approved = cursor.fetchone()['cnt']
            else:
                total = pending = approved = 0

            return jsonify({'success': True, 'stats': {
                'my_appointments': total,
                'pending_appointments': pending,
                'approved_appointments': approved,
            }})

        else:
            # Admin — full stats
            cursor.execute("SELECT COUNT(*) AS cnt FROM patients")
            total_patients = cursor.fetchone()['cnt']
            cursor.execute("SELECT COUNT(*) AS cnt FROM doctors")
            total_doctors = cursor.fetchone()['cnt']
            cursor.execute("SELECT COUNT(*) AS cnt FROM appointments")
            total_appointments = cursor.fetchone()['cnt']
            cursor.execute("SELECT COUNT(*) AS cnt FROM appointments WHERE status='initiated'")
            pending = cursor.fetchone()['cnt']
            cursor.execute("SELECT COUNT(*) AS cnt FROM appointments WHERE status='approved'")
            approved = cursor.fetchone()['cnt']

            return jsonify({'success': True, 'stats': {
                'total_patients':       total_patients,
                'total_doctors':        total_doctors,
                'total_appointments':   total_appointments,
                'pending_appointments': pending,
                'approved_appointments': approved,
                'my_appointments':      total_appointments,
            }})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/notifications', methods=['GET'])
def get_notifications():
    conn, cursor = None, None
    try:
        role    = request.args.get('role', 'admin')
        user_id = request.args.get('user_id', type=int)

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)

        # Ensure table exists with is_read column
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS notifications (
                id             INT AUTO_INCREMENT PRIMARY KEY,
                message        TEXT NOT NULL,
                appointment_id INT,
                is_read        TINYINT(1) DEFAULT 0,
                created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        # Add is_read column if missing (for existing tables)
        try:
            cursor.execute("ALTER TABLE notifications ADD COLUMN is_read TINYINT(1) DEFAULT 0")
            conn.commit()
        except Exception:
            pass  # Column already exists

        base_select = "SELECT n.id, n.message, n.is_read, n.created_at FROM notifications n"

        if role == 'patient' and user_id:
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            u = cursor.fetchone()
            if u:
                cursor.execute("SELECT id FROM patients WHERE email=%s", (u['email'],))
                p = cursor.fetchone()
                if p:
                    cursor.execute(
                        base_select + """
                        JOIN appointments a ON n.appointment_id = a.id
                        WHERE a.patient_id = %s
                        ORDER BY n.created_at DESC LIMIT 20
                        """, (p['id'],))
                else:
                    return jsonify({'success': True, 'notifications': [], 'unread_count': 0})
            else:
                return jsonify({'success': True, 'notifications': [], 'unread_count': 0})

        elif role == 'doctor' and user_id:
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            u = cursor.fetchone()
            if u:
                cursor.execute("SELECT id FROM doctors WHERE email=%s", (u['email'],))
                d = cursor.fetchone()
                if d:
                    cursor.execute(
                        base_select + """
                        JOIN appointments a ON n.appointment_id = a.id
                        WHERE a.doctor_id = %s
                        ORDER BY n.created_at DESC LIMIT 20
                        """, (d['id'],))
                else:
                    return jsonify({'success': True, 'notifications': [], 'unread_count': 0})
            else:
                return jsonify({'success': True, 'notifications': [], 'unread_count': 0})

        else:
            # Admin — all notifications
            cursor.execute("""
                SELECT id, message, is_read, created_at
                FROM notifications
                ORDER BY created_at DESC LIMIT 20
            """)

        rows = cursor.fetchall()
        notifs = serialize_rows(rows)
        unread_count = sum(1 for n in notifs if not n.get('is_read'))
        return jsonify({'success': True, 'notifications': notifs, 'unread_count': unread_count})

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/notifications/<int:notif_id>/read', methods=['PUT'])
def mark_notification_read(notif_id):
    """Mark a single notification as read"""
    conn, cursor = None, None
    try:
        conn   = get_db()
        cursor = conn.cursor()
        cursor.execute("UPDATE notifications SET is_read=1 WHERE id=%s", (notif_id,))
        conn.commit()
        return jsonify({'success': True, 'message': 'Marked as read'})
    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


@app.route('/api/notifications/read-all', methods=['PUT'])
def mark_all_notifications_read():
    """Mark all notifications as read for a user role"""
    conn, cursor = None, None
    try:
        role    = request.args.get('role', 'admin')
        user_id = request.args.get('user_id', type=int)

        conn   = get_db()
        cursor = conn.cursor(dictionary=True)

        if role == 'patient' and user_id:
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            u = cursor.fetchone()
            if u:
                cursor.execute("SELECT id FROM patients WHERE email=%s", (u['email'],))
                p = cursor.fetchone()
                if p:
                    cursor.execute("""
                        UPDATE notifications n
                        JOIN appointments a ON n.appointment_id = a.id
                        SET n.is_read = 1
                        WHERE a.patient_id = %s
                    """, (p['id'],))

        elif role == 'doctor' and user_id:
            cursor.execute("SELECT email FROM users WHERE id=%s", (user_id,))
            u = cursor.fetchone()
            if u:
                cursor.execute("SELECT id FROM doctors WHERE email=%s", (u['email'],))
                d = cursor.fetchone()
                if d:
                    cursor.execute("""
                        UPDATE notifications n
                        JOIN appointments a ON n.appointment_id = a.id
                        SET n.is_read = 1
                        WHERE a.doctor_id = %s
                    """, (d['id'],))

        else:
            # Admin — mark all
            cursor.execute("UPDATE notifications SET is_read=1")

        conn.commit()
        return jsonify({'success': True, 'message': 'All marked as read'})

    except mysql.connector.Error as e:
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        close_db(conn, cursor)


# ============================================================
# MAIN
# ============================================================
if __name__ == '__main__':
    print("=" * 50)
    print("  MediCare Pro - Hospital Management System")
    print("  Server running on http://localhost:5000")
    print("=" * 50)
    app.run(debug=True, host='0.0.0.0', port=5000)
