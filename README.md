# MediCare Pro - Hospital Management System
## Complete Setup Guide (VS Code)

---

## PROJECT FILES STRUCTURE

```
hospital_app/
├── index.html         ← Frontend HTML
├── style.css          ← Frontend CSS
├── app.js             ← Frontend JavaScript
├── app.py             ← Python Flask Backend
├── database.sql       ← MySQL Database Setup
├── requirements.txt   ← Python Libraries
└── README.md          ← This file
```

---

## STEP-BY-STEP SETUP

### STEP 1 — Install Required Software
Before starting, make sure these are installed on your PC:
- **Python 3.8+** → python.org/downloads
- **MySQL Server** → mysql.com/downloads (or use XAMPP/WAMP)
- **VS Code** → code.visualstudio.com
- **Live Server Extension** in VS Code (for frontend)

---

### STEP 2 — Setup MySQL Database

**Option A: Using MySQL CLI**
```
mysql -u root -p
```
Then paste the entire contents of `database.sql` and press Enter.

**Option B: Using MySQL Workbench**
1. Open MySQL Workbench
2. Connect to your local MySQL server
3. Click File → Open SQL Script → select `database.sql`
4. Click the lightning bolt (Execute All) button

**Option C: Using phpMyAdmin (XAMPP/WAMP)**
1. Open http://localhost/phpmyadmin
2. Click "New" to create database named `hospital`
3. Click "Import" tab → Choose File → select `database.sql` → Go

---

### STEP 3 — Configure Database Password in app.py

Open `app.py` and find this section (around line 20):
```python
DB_CONFIG = {
    'host': 'localhost',
    'user': 'root',
    'password': '',      ← PUT YOUR MYSQL PASSWORD HERE
    'database': 'hospital',
}
```
Change `''` to your actual MySQL password. Example: `'password': 'mypassword123'`

---

### STEP 4 — Install Python Libraries

Open VS Code Terminal (Ctrl + `) and run:
```
pip install flask flask-cors mysql-connector-python
```

OR if you have pip3:
```
pip3 install flask flask-cors mysql-connector-python
```

OR using requirements.txt:
```
pip install -r requirements.txt
```

---

### STEP 5 — Start the Python Backend

In VS Code Terminal, navigate to your project folder:
```
cd path/to/hospital_app
```
Then run:
```
python app.py
```

You should see:
```
==================================================
  MediCare Pro - Hospital Management System
  Backend Server Starting on http://localhost:5000
==================================================
* Running on http://0.0.0.0:5000
```

**Keep this terminal open!** The backend must stay running.

---

### STEP 6 — Open the Frontend

**Option A: Using VS Code Live Server (Recommended)**
1. Right-click on `index.html` in VS Code Explorer
2. Click "Open with Live Server"
3. Browser opens at http://127.0.0.1:5500/index.html

**Option B: Direct file open**
1. Double-click `index.html`
2. Opens in your default browser

---

### STEP 7 — Login

**Default Admin Account:**
- Email: `admin@medicare.com`
- Password: `admin123`
- Role: `Admin`

**Or Create New Account:**
Click "Create Account" on the login page and register.

---

## DEFAULT TEST ACCOUNTS (after running database.sql)

| Role    | Email                  | Password  |
|---------|------------------------|-----------|
| Admin   | admin@medicare.com     | admin123  |

---

## FEATURES BY ROLE

### ADMIN View:
- Dashboard with statistics
- Patient Onboarding (register new patients)
- Book Appointment
- View All Appointments (filter by status)
- Patient Records (view details, delete)
- Add Doctor
- Doctor Directory

### DOCTOR View:
- Dashboard
- My Appointments (approve/reject/in-process)
- Send Reminders to patients
- My Patients

### PATIENT View:
- Dashboard
- Book Appointment
- My Appointments
- Find Doctors

---

## APPOINTMENT STATUS FLOW

```
INITIATED → IN-PROCESS → APPROVED
           ↓
        CANCELLED
```

---

## PDF DOWNLOAD

After booking an appointment, a PDF receipt is automatically shown.
You can also click the PDF icon in the appointments table to download any appointment receipt.

---

## TROUBLESHOOTING

**"Connection error" on login:**
→ Make sure `python app.py` is running in terminal

**"Database error" messages:**
→ Check MySQL is running (start XAMPP MySQL or MySQL service)
→ Verify password in `app.py` DB_CONFIG

**CORS errors in browser console:**
→ Make sure flask-cors is installed: `pip install flask-cors`

**"Module not found" Python error:**
→ Run: `pip install flask flask-cors mysql-connector-python`

**Port 5000 already in use:**
→ Change `port=5000` to `port=5001` in last line of `app.py`
→ Also update `const API_BASE = 'http://localhost:5001/api'` in `app.js`

---

## TECH STACK

| Layer      | Technology                     |
|------------|--------------------------------|
| Frontend   | HTML5, CSS3, JavaScript (ES6+) |
| Backend    | Python 3 + Flask               |
| Database   | MySQL 8.0+                     |
| PDF        | jsPDF (via CDN)                |
| Icons      | Font Awesome 6.5               |
| Fonts      | Google Fonts (Playfair+DM Sans)|
