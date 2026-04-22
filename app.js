// ============================================================
// MediCare Pro - Hospital Management System
// app.js
// ============================================================

const API_BASE = 'http://localhost:5000/api';
let currentUser    = null;
let allAppointments = [];
let allPatients    = [];
let allDoctors     = [];
let currentFilter  = 'all';
let currentApptIdForStatus   = null;
let currentApptIdForReminder = null;
let currentDeleteId   = null;
let currentDeleteType = null;
let currentPdfData    = null;
let notifications     = [];
// Track which nav view is currently active (for issue #4 fix)
let currentView = 'viewDashboard';

// ============================================================
// UTILITIES
// ============================================================
function showToast(msg, type = 'success') {
    const t = document.getElementById('toast');
    const icons = { success: 'fas fa-check-circle', error: 'fas fa-times-circle', info: 'fas fa-info-circle', warning: 'fas fa-exclamation-triangle' };
    t.className = `toast show ${type}`;
    t.innerHTML = `<i class="${icons[type] || icons.info}"></i> ${msg}`;
    setTimeout(() => { t.className = 'toast'; }, 3500);
}
function showMsg(id, msg, type) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg;
    el.className = `msg-box ${type}`;
}
function hideMsg(id) {
    const el = document.getElementById(id);
    if (el) el.className = 'msg-box';
}
function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function setFieldError(id, msg) { const el = document.getElementById(id); if (el) el.textContent = msg; }
function clearFieldErrors(...ids) {
    ids.forEach(id => { const el = document.getElementById(id); if (el) el.textContent = ''; });
    document.querySelectorAll('.error').forEach(el => el.classList.remove('error'));
}
function markError(inputId, errId, msg) {
    const input = document.getElementById(inputId);
    if (input) input.classList.add('error');
    setFieldError(errId, msg);
}
function togglePass(inputId, btn) {
    const input = document.getElementById(inputId);
    if (input.type === 'password') { input.type = 'text'; btn.innerHTML = '<i class="fas fa-eye-slash"></i>'; }
    else { input.type = 'password'; btn.innerHTML = '<i class="fas fa-eye"></i>'; }
}
function toggleSidebar() {
    const sb = document.getElementById('sidebar');
    let overlay = document.querySelector('.sidebar-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'sidebar-overlay';
        overlay.onclick = () => { sb.classList.remove('open'); overlay.classList.remove('show'); };
        document.body.appendChild(overlay);
    }
    sb.classList.toggle('open');
    overlay.classList.toggle('show');
}
function toggleNotifications() { document.getElementById('notificationsPanel').classList.toggle('open'); }
document.addEventListener('click', (e) => {
    const panel = document.getElementById('notificationsPanel');
    const bell  = document.querySelector('.notification-bell');
    if (panel && bell && !bell.contains(e.target) && !panel.contains(e.target))
        panel.classList.remove('open');
});
function setDashDate() {
    const el = document.getElementById('dashDate');
    if (!el) return;
    el.textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

// ============================================================
// API HELPER — auto-appends role + user_id to GET requests
// ============================================================
async function apiCall(endpoint, method = 'GET', data = null) {
    let url = `${API_BASE}${endpoint}`;
    if (method === 'GET' && currentUser) {
        const sep = url.includes('?') ? '&' : '?';
        url += `${sep}role=${currentUser.role}&user_id=${currentUser.id}`;
    }
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (data) opts.body = JSON.stringify(data);
    try {
        const res = await fetch(url, opts);
        return await res.json();
    } catch (err) {
        console.error('API Error:', err);
        return { success: false, message: 'Connection error. Make sure the server is running.' };
    }
}

// ============================================================
// AUTHENTICATION
// ============================================================
function switchForm(form) {
    document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
    const map = { register: 'registerForm', login: 'loginForm', forgot: 'forgotForm', reset: 'resetForm' };
    const target = document.getElementById(map[form] || 'loginForm');
    if (target) target.classList.add('active');
    hideMsg('loginMsg'); hideMsg('registerMsg'); hideMsg('forgotMsg'); hideMsg('resetMsg');
}

// Forgot password — Step 1: verify email + phone
async function handleForgotPassword() {
    hideMsg('forgotMsg');
    const email = document.getElementById('forgotEmail').value.trim();
    const phone = document.getElementById('forgotPhone').value.trim();
    let valid = true;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showMsg('forgotMsg','Enter a valid email address','error'); valid = false; }
    if (!phone || !/^[0-9]{10}$/.test(phone))                 { showMsg('forgotMsg','Enter valid 10-digit mobile number','error'); valid = false; }
    if (!valid) return;

    const btn = document.querySelector('#forgotForm .btn-primary');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Verifying...'; btn.disabled = true;
    const res = await apiCall('/forgot-password', 'POST', { email, phone });
    btn.innerHTML = '<i class="fas fa-search"></i> Verify Identity'; btn.disabled = false;

    if (res.success) {
        showMsg('forgotMsg', '✓ ' + res.message, 'success');
        // Store token for reset step
        window._resetToken  = res.reset_token;
        window._resetUserId = res.user_id;
        setTimeout(() => { hideMsg('forgotMsg'); switchForm('reset'); }, 1200);
    } else {
        showMsg('forgotMsg', res.message || 'Verification failed', 'error');
    }
}

// Reset password — Step 2: set new password
async function handleResetPassword() {
    hideMsg('resetMsg');
    const newPass     = document.getElementById('resetNewPass').value;
    const confirmPass = document.getElementById('resetConfirmPass').value;
    if (!newPass || newPass.length < 6)   { showMsg('resetMsg','Password must be at least 6 characters','error'); return; }
    if (newPass !== confirmPass)           { showMsg('resetMsg','Passwords do not match','error'); return; }
    if (!window._resetToken)               { showMsg('resetMsg','Session expired. Start again.','error'); switchForm('forgot'); return; }

    const btn = document.querySelector('#resetForm .btn-primary');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Resetting...'; btn.disabled = true;
    const res = await apiCall('/reset-password', 'POST', {
        user_id:          window._resetUserId,
        reset_token:      window._resetToken,
        new_password:     newPass,
        confirm_password: confirmPass
    });
    btn.innerHTML = '<i class="fas fa-key"></i> Reset Password'; btn.disabled = false;

    if (res.success) {
        showMsg('resetMsg', '✓ ' + res.message, 'success');
        window._resetToken = null; window._resetUserId = null;
        document.getElementById('resetNewPass').value     = '';
        document.getElementById('resetConfirmPass').value = '';
        setTimeout(() => { hideMsg('resetMsg'); switchForm('login'); }, 2000);
    } else {
        showMsg('resetMsg', res.message || 'Reset failed', 'error');
    }
}

async function handleLogin() {
    hideMsg('loginMsg');
    clearFieldErrors('loginEmailErr', 'loginPassErr', 'loginRoleErr');
    const email    = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const role     = document.getElementById('loginRole').value;
    let valid = true;
    if (!email)                                        { markError('loginEmail',    'loginEmailErr', 'Email is required');         valid = false; }
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ markError('loginEmail',  'loginEmailErr', 'Enter a valid email');        valid = false; }
    if (!password)                                     { markError('loginPassword', 'loginPassErr',  'Password is required');      valid = false; }
    else if (password.length < 6)                      { markError('loginPassword', 'loginPassErr',  'Min 6 characters required'); valid = false; }
    if (!role)                                         { markError('loginRole',     'loginRoleErr',  'Please select your role');   valid = false; }
    if (!valid) return;

    const btn = document.querySelector('#loginForm .btn-primary');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Signing in...'; btn.disabled = true;
    const res = await apiCall('/login', 'POST', { email, password, role });
    btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Sign In'; btn.disabled = false;

    if (res.success) {
        currentUser = res.user;
        // FIX #4: Always start fresh on dashboard — reset saved view
        currentUser._lastView = 'viewDashboard';
        localStorage.setItem('medicare_user', JSON.stringify(currentUser));
        showMsg('loginMsg', `✓ Welcome back, ${res.user.name}!`, 'success');
        setTimeout(() => initDashboard(), 900);
    } else {
        showMsg('loginMsg', res.message || 'Invalid credentials', 'error');
    }
}

async function handleRegister() {
    hideMsg('registerMsg');
    clearFieldErrors('regNameErr', 'regEmailErr', 'regPhoneErr', 'regPassErr', 'regRoleErr');
    const name     = document.getElementById('regName').value.trim();
    const email    = document.getElementById('regEmail').value.trim();
    const phone    = document.getElementById('regPhone').value.trim();
    const password = document.getElementById('regPassword').value;
    const role     = document.getElementById('regRole').value;
    let valid = true;
    if (!name || name.length < 2)                          { markError('regName',     'regNameErr', 'Full name required (min 2 chars)');  valid = false; }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ markError('regEmail',  'regEmailErr', 'Valid email required');              valid = false; }
    if (!phone || !/^[0-9]{10}$/.test(phone))              { markError('regPhone',    'regPhoneErr', 'Valid 10-digit phone required');     valid = false; }
    if (!password || password.length < 6)                  { markError('regPassword', 'regPassErr',  'Password min 6 characters');        valid = false; }
    if (!role)                                             { markError('regRole',     'regRoleErr',  'Select your role');                 valid = false; }
    if (!valid) return;

    const btn = document.querySelector('#registerForm .btn-primary');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating...'; btn.disabled = true;
    const res = await apiCall('/register', 'POST', { name, email, phone, password, role });
    btn.innerHTML = '<i class="fas fa-user-plus"></i> Create Account'; btn.disabled = false;
    if (res.success) {
        showMsg('registerMsg', '✓ Account created! You can now sign in.', 'success');
        setTimeout(() => switchForm('login'), 1500);
    } else {
        showMsg('registerMsg', res.message || 'Registration failed', 'error');
    }
}

function logout() {
    currentUser = null;
    allAppointments = []; allPatients = []; allDoctors = [];
    localStorage.removeItem('medicare_user');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('loginPage').classList.add('active');
    document.getElementById('loginEmail').value    = '';
    document.getElementById('loginPassword').value = '';
    document.getElementById('loginRole').value     = '';
    hideMsg('loginMsg'); hideMsg('registerMsg');
    document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
    document.getElementById('loginForm').classList.add('active');
    showToast('Logged out successfully', 'info');
}

// ============================================================
// DASHBOARD INIT
// ============================================================
function initDashboard() {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('dashboardPage').classList.add('active');
    buildSidebar();
    setDashDate();
    document.getElementById('userNameSidebar').textContent  = currentUser.name;
    document.getElementById('userRoleSidebar').textContent  = currentUser.role.charAt(0).toUpperCase() + currentUser.role.slice(1);
    document.getElementById('userAvatarSidebar').textContent = currentUser.name.charAt(0).toUpperCase();
    // FIX #4: Always open Dashboard on every login/refresh
    navigateTo('viewDashboard');
}

function buildSidebar() {
    const role  = currentUser.role;
    let items = [];
    if (role === 'patient') {
        items = [
            { icon: 'fas fa-tachometer-alt', label: 'Dashboard',        view: 'viewDashboard' },
            { icon: 'fas fa-calendar-plus',  label: 'Book Appointment',  view: 'viewBookAppointment' },
            { icon: 'fas fa-calendar-alt',   label: 'My Appointments',   view: 'viewAppointments' },
            { icon: 'fas fa-stethoscope',    label: 'Find Doctors',      view: 'viewDoctors' },
        ];
    } else if (role === 'doctor') {
        items = [
            { icon: 'fas fa-tachometer-alt', label: 'Dashboard',         view: 'viewDashboard' },
            { icon: 'fas fa-clipboard-list', label: 'My Appointments',    view: 'viewDoctorAppointments' },
            { icon: 'fas fa-users',          label: 'My Patients',        view: 'viewPatients' },
        ];
    } else {
        items = [
            { icon: 'fas fa-tachometer-alt', label: 'Dashboard',         view: 'viewDashboard' },
            { icon: 'fas fa-user-plus',      label: 'Onboard Patient',   view: 'viewPatientOnboard' },
            { icon: 'fas fa-calendar-plus',  label: 'Book Appointment',  view: 'viewBookAppointment' },
            { icon: 'fas fa-calendar-alt',   label: 'All Appointments',  view: 'viewAppointments' },
            { icon: 'fas fa-users',          label: 'Patients',          view: 'viewPatients' },
            { icon: 'fas fa-user-md',        label: 'Add Doctor',        view: 'viewAddDoctor' },
            { icon: 'fas fa-stethoscope',    label: 'Doctors',           view: 'viewDoctors' },
        ];
    }
    document.getElementById('sidebarNav').innerHTML =
        '<div class="nav-section-label">Navigation</div>' +
        items.map(item => `
            <div class="nav-item" onclick="navigateTo('${item.view}', this)" data-view="${item.view}">
                <i class="${item.icon}"></i><span>${item.label}</span>
            </div>`).join('');
}

// ============================================================
// NAVIGATION
// ============================================================
const VIEW_TITLES = {
    viewDashboard:          'Dashboard',
    viewPatientOnboard:     'Patient Onboarding',
    viewBookAppointment:    'Book Appointment',
    viewAppointments:       'Appointments',
    viewPatients:           'Patient Records',
    viewAddDoctor:          'Add Doctor',
    viewDoctors:            'Doctor Directory',
    viewDoctorAppointments: 'My Appointments'
};

function navigateTo(viewId, el) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const view = document.getElementById(viewId);
    if (view) view.classList.add('active');
    // Highlight correct sidebar item
    if (el) { el.classList.add('active'); }
    else {
        const navItem = document.querySelector(`.nav-item[data-view="${viewId}"]`);
        if (navItem) navItem.classList.add('active');
    }
    document.getElementById('topbarTitle').textContent = VIEW_TITLES[viewId] || 'Dashboard';
    currentView = viewId;

    if      (viewId === 'viewDashboard')          loadDashboard();
    else if (viewId === 'viewAppointments')        loadAppointments();
    else if (viewId === 'viewPatients')            loadPatients();
    else if (viewId === 'viewDoctors')             loadDoctors();
    else if (viewId === 'viewBookAppointment')     setupBookAppointmentView();
    else if (viewId === 'viewDoctorAppointments')  loadDoctorAppointments();

    const sb = document.getElementById('sidebar');
    const overlay = document.querySelector('.sidebar-overlay');
    if (sb && window.innerWidth < 900) { sb.classList.remove('open'); if (overlay) overlay.classList.remove('show'); }
}

// ============================================================
// DASHBOARD
// ============================================================
async function loadDashboard() {
    const role = currentUser.role;
    document.getElementById('dashGreeting').textContent = `Welcome, ${currentUser.name}!`;
    const res = await apiCall('/dashboard-stats');
    if (res.success) {
        const s = res.stats;
        let html = '';
        if (role === 'admin') {
            html = `
                <div class="stat-card blue"><div class="stat-icon"><i class="fas fa-users"></i></div><div class="stat-info"><div class="stat-number">${s.total_patients||0}</div><div class="stat-label">Total Patients</div></div></div>
                <div class="stat-card green"><div class="stat-icon"><i class="fas fa-user-md"></i></div><div class="stat-info"><div class="stat-number">${s.total_doctors||0}</div><div class="stat-label">Doctors</div></div></div>
                <div class="stat-card orange"><div class="stat-icon"><i class="fas fa-calendar-check"></i></div><div class="stat-info"><div class="stat-number">${s.total_appointments||0}</div><div class="stat-label">Total Appointments</div></div></div>
                <div class="stat-card purple"><div class="stat-icon"><i class="fas fa-clock"></i></div><div class="stat-info"><div class="stat-number">${s.pending_appointments||0}</div><div class="stat-label">Pending</div></div></div>`;
        } else if (role === 'patient') {
            html = `
                <div class="stat-card blue"><div class="stat-icon"><i class="fas fa-calendar-check"></i></div><div class="stat-info"><div class="stat-number">${s.my_appointments||0}</div><div class="stat-label">My Appointments</div></div></div>
                <div class="stat-card green"><div class="stat-icon"><i class="fas fa-check-circle"></i></div><div class="stat-info"><div class="stat-number">${s.approved_appointments||0}</div><div class="stat-label">Approved</div></div></div>
                <div class="stat-card orange"><div class="stat-icon"><i class="fas fa-clock"></i></div><div class="stat-info"><div class="stat-number">${s.pending_appointments||0}</div><div class="stat-label">Pending</div></div></div>
                <div class="stat-card purple"><div class="stat-icon"><i class="fas fa-times-circle"></i></div><div class="stat-info"><div class="stat-number">${s.cancelled_appointments||0}</div><div class="stat-label">Cancelled</div></div></div>`;
        } else {
            html = `
                <div class="stat-card blue"><div class="stat-icon"><i class="fas fa-clipboard-list"></i></div><div class="stat-info"><div class="stat-number">${s.my_appointments||0}</div><div class="stat-label">My Appointments</div></div></div>
                <div class="stat-card orange"><div class="stat-icon"><i class="fas fa-hourglass-half"></i></div><div class="stat-info"><div class="stat-number">${s.pending_appointments||0}</div><div class="stat-label">Pending Review</div></div></div>
                <div class="stat-card green"><div class="stat-icon"><i class="fas fa-check-double"></i></div><div class="stat-info"><div class="stat-number">${s.approved_appointments||0}</div><div class="stat-label">Approved</div></div></div>`;
        }
        document.getElementById('statsGrid').innerHTML = html;
    }
    const apptRes = await apiCall('/appointments');
    const cardsEl = document.getElementById('dashCards');
    if (apptRes.success && apptRes.appointments.length > 0) {
        cardsEl.innerHTML = `<div class="dash-card">
            <div class="dash-card-title"><i class="fas fa-clock"></i> Recent Appointments</div>
            ${apptRes.appointments.slice(0,5).map(a => `
                <div class="quick-appt-item">
                    <div><div class="qa-name">${a.patient_name}</div><div class="qa-detail">Dr. ${a.doctor_name} · ${a.appointment_date}</div></div>
                    <span class="status-badge badge-${(a.status||'initiated').replace(' ','-')}">${a.status}</span>
                </div>`).join('')}
        </div>`;
    } else {
        cardsEl.innerHTML = `<div class="dash-card"><div class="dash-card-title"><i class="fas fa-clock"></i> Recent Appointments</div><p style="color:var(--text-light);font-size:13px;text-align:center;padding:20px 0">No appointments yet</p></div>`;
    }
    loadNotifications();
}

// ============================================================
// NOTIFICATIONS
// ============================================================
async function loadNotifications() {
    const res = await apiCall('/notifications');
    if (!res.success) return;
    notifications = res.notifications || [];
    const unread  = res.unread_count || 0;
    const badge   = document.getElementById('notifBadge');
    if (badge) { badge.textContent = unread; badge.style.display = unread > 0 ? 'flex' : 'none'; }
    const list = document.getElementById('notifList');
    if (!list) return;
    if (!notifications.length) { list.innerHTML = '<p class="no-notif"><i class="fas fa-bell-slash"></i><br>No notifications</p>'; return; }
    list.innerHTML = notifications.map(n => `
        <div class="notif-item ${n.is_read ? 'notif-read' : 'notif-unread'}" id="notif-${n.id}">
            <div class="notif-body">
                <div class="notif-title">${n.message}</div>
                <div class="notif-time"><i class="fas fa-clock"></i> ${n.created_at||''}</div>
            </div>
            ${!n.is_read
                ? `<button class="notif-read-btn" onclick="markNotifRead(${n.id})" title="Mark as read"><i class="fas fa-check"></i></button>`
                : `<span class="notif-read-tick"><i class="fas fa-check-double"></i></span>`}
        </div>`).join('');
}
async function markNotifRead(notifId) {
    const res = await apiCall(`/notifications/${notifId}/read`, 'PUT');
    if (res.success) {
        const item = document.getElementById(`notif-${notifId}`);
        if (item) {
            item.classList.replace('notif-unread', 'notif-read');
            const btn = item.querySelector('.notif-read-btn');
            if (btn) btn.outerHTML = `<span class="notif-read-tick"><i class="fas fa-check-double"></i></span>`;
        }
        const badge = document.getElementById('notifBadge');
        if (badge) { const n = Math.max(0,(parseInt(badge.textContent)||0)-1); badge.textContent = n; badge.style.display = n>0?'flex':'none'; }
    }
}
async function markAllNotifRead() {
    const res = await apiCall('/notifications/read-all', 'PUT');
    if (res.success) { showToast('All notifications marked as read', 'success'); loadNotifications(); }
}

// ============================================================
// PATIENT MANAGEMENT
// ============================================================
async function onboardPatient() {
    hideMsg('patientOnboardMsg');
    clearFieldErrors('pNameErr','pAgeErr','pGenderErr','pPhoneErr','pEmailErr');
    const name              = document.getElementById('pName').value.trim();
    const age               = document.getElementById('pAge').value;
    const gender            = document.getElementById('pGender').value;
    const phone             = document.getElementById('pPhone').value.trim();
    const email             = document.getElementById('pEmail').value.trim();
    const blood_group       = document.getElementById('pBlood').value;
    const address           = document.getElementById('pAddress').value.trim();
    const medical_history   = document.getElementById('pMedHistory').value.trim();
    const emergency_contact = document.getElementById('pEmergency').value.trim();
    let valid = true;
    // FIX #5: All mandatory field validations
    if (!name || name.length < 2)                             { markError('pName',   'pNameErr',   'Full name is required (min 2 chars)'); valid = false; }
    if (!age || age < 1 || age > 150)                         { markError('pAge',    'pAgeErr',    'Valid age is required (1-150)');       valid = false; }
    if (!gender)                                              { markError('pGender', 'pGenderErr', 'Gender is required');                  valid = false; }
    // FIX #2: Phone max 10 digits
    if (!phone || !/^[0-9]{10}$/.test(phone))                 { markError('pPhone',  'pPhoneErr',  'Valid 10-digit phone is required');    valid = false; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))  { markError('pEmail',  'pEmailErr',  'Enter a valid email address');         valid = false; }
    // FIX #2: Emergency contact max 10 digits
    if (emergency_contact && !/^[0-9]{10}$/.test(emergency_contact)) {
        showMsg('patientOnboardMsg', 'Emergency contact must be 10 digits', 'error'); valid = false;
    }
    if (!valid) return;
    const res = await apiCall('/patients', 'POST', { name, age, gender, phone, email, blood_group, address, medical_history, emergency_contact });
    if (res.success) {
        showToast('Patient registered successfully!', 'success');
        clearPatientForm();                         // clear form immediately
        // FIX #3: auto-hide msg after 3s then redirect to patients list
        showMsg('patientOnboardMsg', '✓ Patient registered successfully!', 'success');
        setTimeout(() => { hideMsg('patientOnboardMsg'); navigateTo('viewPatients'); }, 2500);
    }
    else { showMsg('patientOnboardMsg', res.message || 'Failed to register patient', 'error'); }
}

async function loadPatients() {
    const res = await apiCall('/patients');
    if (!res.success) return;
    allPatients = res.patients;
    renderPatientsTable(allPatients);
}

function renderPatientsTable(patients) {
    const tbody   = document.getElementById('patientTableBody');
    const isAdmin = currentUser.role === 'admin';
    if (!patients.length) {
        tbody.innerHTML = `<tr><td colspan="7"><div class="no-data"><i class="fas fa-users"></i>No patients found</div></td></tr>`;
        return;
    }
    tbody.innerHTML = patients.map((p, i) => `
        <tr>
            <td>${i+1}</td>
            <td><strong>${p.name}</strong></td>
            <td>${p.age}</td>
            <td>${p.gender}</td>
            <td>${p.phone}</td>
            <td>${p.blood_group||'—'}</td>
            <td>
                <div class="action-btns">
                    <button class="btn-sm btn-sm-primary" onclick="viewPatientDetail(${p.id})"><i class="fas fa-eye"></i> View</button>
                    ${isAdmin ? `<button class="btn-sm btn-sm-warning" onclick="openEditPatientModal(${p.id})"><i class="fas fa-edit"></i> Edit</button>` : ''}
                    ${isAdmin ? `<button class="btn-sm btn-sm-danger"  onclick="confirmDelete(${p.id},'patient')"><i class="fas fa-trash"></i> Delete</button>` : ''}
                </div>
            </td>
        </tr>`).join('');
}

function searchPatients() {
    const q = document.getElementById('patientSearch').value.toLowerCase();
    renderPatientsTable(allPatients.filter(p => p.name.toLowerCase().includes(q) || (p.phone||'').includes(q)));
}

async function viewPatientDetail(id) {
    const res = await apiCall(`/patients/${id}`);
    if (!res.success) return;
    const p = res.patient;
    document.getElementById('patientDetailContent').innerHTML = `
        <div class="detail-grid">
            <div class="detail-item"><div class="detail-label">Full Name</div><div class="detail-value">${p.name}</div></div>
            <div class="detail-item"><div class="detail-label">Age</div><div class="detail-value">${p.age} years</div></div>
            <div class="detail-item"><div class="detail-label">Gender</div><div class="detail-value">${p.gender}</div></div>
            <div class="detail-item"><div class="detail-label">Phone</div><div class="detail-value">${p.phone}</div></div>
            <div class="detail-item"><div class="detail-label">Email</div><div class="detail-value">${p.email||'—'}</div></div>
            <div class="detail-item"><div class="detail-label">Blood Group</div><div class="detail-value">${p.blood_group||'—'}</div></div>
            <div class="detail-item detail-full"><div class="detail-label">Address</div><div class="detail-value">${p.address||'—'}</div></div>
            <div class="detail-item detail-full"><div class="detail-label">Medical History</div><div class="detail-value">${p.medical_history||'None'}</div></div>
            <div class="detail-item"><div class="detail-label">Emergency Contact</div><div class="detail-value">${p.emergency_contact||'—'}</div></div>
            <div class="detail-item"><div class="detail-label">Registered On</div><div class="detail-value">${p.created_at||'—'}</div></div>
        </div>`;
    openModal('patientDetailModal');
}

// FIX #7: Edit patient — only admin
async function openEditPatientModal(id) {
    if (currentUser.role !== 'admin') { showToast('Only admin can edit patient details', 'error'); return; }
    const res = await apiCall(`/patients/${id}`);
    if (!res.success) return;
    const p = res.patient;
    document.getElementById('editPatientId').value        = p.id;
    document.getElementById('editPName').value            = p.name;
    document.getElementById('editPAge').value             = p.age;
    document.getElementById('editPGender').value          = p.gender;
    document.getElementById('editPPhone').value           = p.phone;
    document.getElementById('editPEmail').value           = p.email||'';
    document.getElementById('editPBlood').value           = p.blood_group||'';
    document.getElementById('editPAddress').value         = p.address||'';
    document.getElementById('editPMedHistory').value      = p.medical_history||'';
    document.getElementById('editPEmergency').value       = p.emergency_contact||'';
    hideMsg('editPatientMsg');
    openModal('editPatientModal');
}
async function saveEditPatient() {
    hideMsg('editPatientMsg');
    const id              = document.getElementById('editPatientId').value;
    const name            = document.getElementById('editPName').value.trim();
    const age             = document.getElementById('editPAge').value;
    const gender          = document.getElementById('editPGender').value;
    const phone           = document.getElementById('editPPhone').value.trim();
    const email           = document.getElementById('editPEmail').value.trim();
    const blood_group     = document.getElementById('editPBlood').value;
    const address         = document.getElementById('editPAddress').value.trim();
    const medical_history = document.getElementById('editPMedHistory').value.trim();
    const emergency_contact = document.getElementById('editPEmergency').value.trim();
    // FIX #5: Validation
    if (!name)                             { showMsg('editPatientMsg','Name is required','error'); return; }
    if (!age || age<1 || age>150)          { showMsg('editPatientMsg','Valid age required','error'); return; }
    if (!gender)                           { showMsg('editPatientMsg','Gender is required','error'); return; }
    if (!/^[0-9]{10}$/.test(phone))        { showMsg('editPatientMsg','Valid 10-digit phone required','error'); return; }
    if (emergency_contact && !/^[0-9]{10}$/.test(emergency_contact)) { showMsg('editPatientMsg','Emergency contact must be 10 digits','error'); return; }
    const res = await apiCall(`/patients/${id}`, 'PUT', { name, age, gender, phone, email, blood_group, address, medical_history, emergency_contact });
    if (res.success) { showToast('Patient updated!','success'); closeModal('editPatientModal'); loadPatients(); }
    else             { showMsg('editPatientMsg', res.message||'Update failed','error'); }
}

function confirmDelete(id, type) {
    currentDeleteId = id; currentDeleteType = type;
    document.getElementById('deleteConfirmText').textContent = `Are you sure you want to delete this ${type}? This action cannot be undone.`;
    document.getElementById('confirmDeleteBtn').onclick = () => executeDelete();
    openModal('deleteConfirmModal');
}
async function executeDelete() {
    closeModal('deleteConfirmModal');
    const endpoint = currentDeleteType === 'patient' ? `/patients/${currentDeleteId}` : `/doctors/${currentDeleteId}`;
    const res = await apiCall(endpoint, 'DELETE');
    if (res.success) { showToast(`${currentDeleteType} deleted`, 'success'); currentDeleteType === 'patient' ? loadPatients() : loadDoctors(); }
    else             { showToast(res.message || 'Delete failed', 'error'); }
}
function clearPatientForm() {
    ['pName','pAge','pGender','pPhone','pEmail','pBlood','pAddress','pMedHistory','pEmergency'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
    hideMsg('patientOnboardMsg');
}

// ============================================================
// DOCTOR MANAGEMENT
// ============================================================
async function addDoctor() {
    hideMsg('doctorMsg');
    clearFieldErrors('dNameErr','dSpecErr','dPhoneErr','dEmailErr','dExpErr');
    const name           = document.getElementById('dName').value.trim();
    const specialization = document.getElementById('dSpecialization').value.trim();
    const phone          = document.getElementById('dPhone').value.trim();
    const email          = document.getElementById('dEmail').value.trim();
    const experience     = document.getElementById('dExperience').value;
    const qualification  = document.getElementById('dQualification').value.trim();
    const available_days = document.getElementById('dAvailableDays').value.trim();
    let valid = true;
    // FIX #5: Mandatory validations
    if (!name || name.length < 2)                              { markError('dName',          'dNameErr', 'Doctor name is required');           valid = false; }
    if (!specialization)                                       { markError('dSpecialization', 'dSpecErr', 'Specialization is required');        valid = false; }
    // FIX #2: Phone 10 digits only
    if (!phone || !/^[0-9]{10}$/.test(phone))                  { markError('dPhone',          'dPhoneErr','Valid 10-digit phone is required');  valid = false; }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))   { markError('dEmail',          'dEmailErr','Valid email is required');           valid = false; }
    if (!experience || experience < 0)                         { markError('dExperience',     'dExpErr',  'Experience is required');            valid = false; }
    if (!valid) return;
    const res = await apiCall('/doctors', 'POST', { name, specialization, phone, email, experience, qualification, available_days });
    if (res.success) {
        showToast('Doctor added successfully!', 'success');
        clearDoctorForm();
        // FIX #3: auto-hide msg after 2.5s then navigate to doctors list
        showMsg('doctorMsg', '✓ Doctor added successfully!', 'success');
        setTimeout(() => { hideMsg('doctorMsg'); navigateTo('viewDoctors'); }, 2500);
    }
    else { showMsg('doctorMsg', res.message || 'Failed to add doctor', 'error'); }
}

async function loadDoctors() {
    const res = await apiCall('/doctors');
    if (!res.success) return;
    allDoctors = res.doctors;
    renderDoctorGrid(allDoctors);
}
function renderDoctorGrid(doctors) {
    const grid    = document.getElementById('doctorGrid');
    const isAdmin = currentUser.role === 'admin';
    if (!doctors.length) { grid.innerHTML = `<div class="no-data"><i class="fas fa-user-md"></i><p>No doctors found</p></div>`; return; }
    grid.innerHTML = doctors.map(d => `
        <div class="doctor-card">
            <div class="doctor-avatar">${d.name.charAt(0).toUpperCase()}</div>
            <div class="doctor-name">Dr. ${d.name}</div>
            <div class="doctor-spec"><i class="fas fa-stethoscope"></i> ${d.specialization}</div>
            <div class="doctor-meta">
                <div><i class="fas fa-phone"></i> ${d.phone}</div>
                <div><i class="fas fa-envelope"></i> ${d.email}</div>
                <div><i class="fas fa-graduation-cap"></i> ${d.qualification||'—'}</div>
                <div><i class="fas fa-briefcase"></i> ${d.experience} years experience</div>
                <div><i class="fas fa-calendar"></i> ${d.available_days||'—'}</div>
            </div>
            ${isAdmin ? `<div style="margin-top:14px;display:flex;gap:8px">
                <button class="btn-sm btn-sm-warning" onclick="openEditDoctorModal(${d.id})"><i class="fas fa-edit"></i> Edit</button>
                <button class="btn-sm btn-sm-danger"  onclick="confirmDelete(${d.id},'doctor')"><i class="fas fa-trash"></i> Remove</button>
            </div>` : ''}
        </div>`).join('');
}

// FIX #7: Edit doctor — only admin
async function openEditDoctorModal(id) {
    if (currentUser.role !== 'admin') { showToast('Only admin can edit doctor details','error'); return; }
    const res = await apiCall(`/doctors/${id}`);
    if (!res.success) return;
    const d = res.doctor;
    document.getElementById('editDoctorId').value            = d.id;
    document.getElementById('editDName').value               = d.name;
    document.getElementById('editDSpec').value               = d.specialization;
    document.getElementById('editDPhone').value              = d.phone;
    document.getElementById('editDEmail').value              = d.email;
    document.getElementById('editDExp').value                = d.experience;
    document.getElementById('editDQual').value               = d.qualification||'';
    document.getElementById('editDDays').value               = d.available_days||'';
    hideMsg('editDoctorMsg');
    openModal('editDoctorModal');
}
async function saveEditDoctor() {
    hideMsg('editDoctorMsg');
    const id           = document.getElementById('editDoctorId').value;
    const name         = document.getElementById('editDName').value.trim();
    const specialization = document.getElementById('editDSpec').value.trim();
    const phone        = document.getElementById('editDPhone').value.trim();
    const email        = document.getElementById('editDEmail').value.trim();
    const experience   = document.getElementById('editDExp').value;
    const qualification  = document.getElementById('editDQual').value.trim();
    const available_days = document.getElementById('editDDays').value.trim();
    if (!name)                              { showMsg('editDoctorMsg','Name is required','error'); return; }
    if (!specialization)                    { showMsg('editDoctorMsg','Specialization is required','error'); return; }
    if (!/^[0-9]{10}$/.test(phone))         { showMsg('editDoctorMsg','Valid 10-digit phone required','error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showMsg('editDoctorMsg','Valid email required','error'); return; }
    const res = await apiCall(`/doctors/${id}`, 'PUT', { name, specialization, phone, email, experience, qualification, available_days });
    if (res.success) { showToast('Doctor updated!','success'); closeModal('editDoctorModal'); loadDoctors(); }
    else             { showMsg('editDoctorMsg', res.message||'Update failed','error'); }
}

async function loadDoctorsDropdown() {
    const res = await apiCall('/doctors');
    if (!res.success) return;
    document.getElementById('apptDoctor').innerHTML = '<option value="">-- Select Doctor --</option>' +
        res.doctors.map(d => `<option value="${d.id}">${d.name} (${d.specialization})</option>`).join('');
}
async function loadPatientsDropdown() {
    const res = await apiCall('/patients');
    if (!res.success) return;
    document.getElementById('apptPatient').innerHTML = '<option value="">-- Select Patient --</option>' +
        res.patients.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
}
function clearDoctorForm() {
    ['dName','dSpecialization','dPhone','dEmail','dExperience','dQualification','dAvailableDays'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
    hideMsg('doctorMsg');
}

// ============================================================
// APPOINTMENTS
// ============================================================
async function setupBookAppointmentView() {
    const patientGroup = document.getElementById('apptPatient')?.closest('.form-group');
    if (currentUser.role === 'patient') {
        if (patientGroup) patientGroup.style.display = 'none';
        if (!currentUser._patient_id) {
            const res = await fetch(`${API_BASE}/appointments/patient-id?user_id=${currentUser.id}`);
            const data = await res.json();
            if (data.success) { currentUser._patient_id = data.patient_id; localStorage.setItem('medicare_user', JSON.stringify(currentUser)); }
            else { showMsg('appointmentMsg', data.message || 'Patient record not found. Contact admin.', 'error'); }
        }
    } else {
        if (patientGroup) patientGroup.style.display = '';
        loadPatientsDropdown();
    }
    loadDoctorsDropdown();
}

async function bookAppointment() {
    hideMsg('appointmentMsg');
    clearFieldErrors('apptPatientErr','apptDoctorErr','apptDateErr','apptTimeErr','apptReasonErr');
    let patient_id;
    if (currentUser.role === 'patient') {
        patient_id = currentUser._patient_id;
        if (!patient_id) { showMsg('appointmentMsg','Your account is not linked to a patient record. Contact admin.','error'); return; }
    } else {
        patient_id = document.getElementById('apptPatient').value;
        if (!patient_id) { markError('apptPatient','apptPatientErr','Select a patient'); return; }
    }
    const doctor_id        = document.getElementById('apptDoctor').value;
    const appointment_date = document.getElementById('apptDate').value;
    const appointment_time = document.getElementById('apptTime').value;
    const reason           = document.getElementById('apptReason').value.trim();
    let valid = true;
    if (!doctor_id)        { markError('apptDoctor',  'apptDoctorErr', 'Select a doctor');             valid = false; }
    if (!appointment_date) { markError('apptDate',    'apptDateErr',   'Appointment date is required'); valid = false; }
    else if (new Date(appointment_date) < new Date().setHours(0,0,0,0)) { markError('apptDate','apptDateErr','Date cannot be in the past'); valid = false; }
    if (!appointment_time) { markError('apptTime',    'apptTimeErr',   'Appointment time is required'); valid = false; }
    if (!reason)           { markError('apptReason',  'apptReasonErr', 'Reason is required');           valid = false; }
    if (!valid) return;
    const res = await apiCall('/appointments', 'POST', { patient_id, doctor_id, appointment_date, appointment_time, reason });
    if (res.success) { showMsg('appointmentMsg','✓ Appointment booked successfully!','success'); showToast('Appointment booked!','success'); showAppointmentPDF(res.appointment); clearApptForm(); }
    else             { showMsg('appointmentMsg', res.message||'Booking failed','error'); }
}

async function loadAppointments() {
    const res = await apiCall('/appointments');
    if (!res.success) return;
    allAppointments = res.appointments;
    renderAppointmentsTable(allAppointments);
}
function filterAppointments(status, el) {
    currentFilter = status;
    document.querySelectorAll('#viewAppointments .filter-tab').forEach(t => t.classList.remove('active'));
    if (el) el.classList.add('active');
    renderAppointmentsTable(status === 'all' ? allAppointments : allAppointments.filter(a => a.status === status));
}
function searchAppointments() {
    const q = document.getElementById('apptSearch').value.toLowerCase();
    const filtered = allAppointments.filter(a => a.patient_name.toLowerCase().includes(q) || a.doctor_name.toLowerCase().includes(q) || a.status.toLowerCase().includes(q) || (a.reason||'').toLowerCase().includes(q));
    renderAppointmentsTable(currentFilter === 'all' ? filtered : filtered.filter(a => a.status === currentFilter));
}

function renderAppointmentsTable(appts) {
    const tbody   = document.getElementById('appointmentTableBody');
    // FIX #3: Patient cannot change status — only admin and doctor can
    const canEdit = currentUser.role === 'admin' || currentUser.role === 'doctor';
    if (!appts.length) { tbody.innerHTML = `<tr><td colspan="7"><div class="no-data"><i class="fas fa-calendar-times"></i>No appointments found</div></td></tr>`; return; }
    tbody.innerHTML = appts.map((a, i) => `
        <tr>
            <td>${i+1}</td>
            <td><strong>${a.patient_name}</strong></td>
            <td>Dr. ${a.doctor_name}</td>
            <td>${a.appointment_date} ${a.appointment_time||''}</td>
            <td>${a.reason||'—'}</td>
            <td><span class="status-badge badge-${(a.status||'initiated').replace(' ','-')}">${a.status}</span></td>
            <td>
                <div class="action-btns">
                    ${canEdit ? `<button class="btn-sm btn-sm-primary" onclick="openStatusModal(${a.id})"><i class="fas fa-edit"></i> Status</button>` : '<span style="font-size:12px;color:var(--text-light)">View only</span>'}
                    <button class="btn-sm btn-sm-info" onclick="showAppointmentPDF(${JSON.stringify(a).replace(/"/g,'&quot;')})"><i class="fas fa-file-pdf"></i></button>
                </div>
            </td>
        </tr>`).join('');
}

// FIX #1: Doctor appointments — only THIS doctor's (filtered by backend via role+user_id)
async function loadDoctorAppointments() {
    const res = await apiCall('/appointments/my');
    if (!res.success) return;
    allAppointments = res.appointments;
    renderDoctorApptTable(allAppointments);
}
function filterDoctorAppts(status, el) {
    document.querySelectorAll('#viewDoctorAppointments .filter-tab').forEach(t => t.classList.remove('active'));
    if (el) el.classList.add('active');
    renderDoctorApptTable(status === 'all' ? allAppointments : allAppointments.filter(a => a.status === status));
}
function renderDoctorApptTable(appts) {
    const tbody = document.getElementById('doctorApptTableBody');
    if (!appts.length) { tbody.innerHTML = `<tr><td colspan="6"><div class="no-data"><i class="fas fa-calendar-times"></i>No appointments found</div></td></tr>`; return; }
    tbody.innerHTML = appts.map((a,i) => `
        <tr>
            <td>${i+1}</td>
            <td><strong>${a.patient_name}</strong></td>
            <td>${a.appointment_date} ${a.appointment_time||''}</td>
            <td>${a.reason||'—'}</td>
            <td><span class="status-badge badge-${(a.status||'initiated').replace(' ','-')}">${a.status}</span></td>
            <td>
                <div class="action-btns">
                    <button class="btn-sm btn-sm-success" onclick="quickUpdateStatus(${a.id},'approved')"><i class="fas fa-check"></i> Approve</button>
                    <button class="btn-sm btn-sm-warning" onclick="quickUpdateStatus(${a.id},'in-process')"><i class="fas fa-sync"></i> In Process</button>
                    <button class="btn-sm btn-sm-danger"  onclick="quickUpdateStatus(${a.id},'cancelled')"><i class="fas fa-times"></i> Cancel</button>
                    <button class="btn-sm btn-sm-info"    onclick="openReminderModal(${a.id})"><i class="fas fa-bell"></i> Remind</button>
                </div>
            </td>
        </tr>`).join('');
}

// FIX #1: My Patients for Doctor — only patients who have appointments with this doctor
async function loadPatients() {
    const res = await apiCall('/patients');
    if (!res.success) return;
    allPatients = res.patients;
    renderPatientsTable(allPatients);
}

function openStatusModal(apptId) {
    currentApptIdForStatus = apptId;
    document.getElementById('updateStatusBtn').onclick = () => updateApptStatus();
    openModal('statusModal');
}
async function updateApptStatus() {
    const status = document.getElementById('newStatus').value;
    const notes  = document.getElementById('statusNotes').value.trim();
    const res    = await apiCall(`/appointments/${currentApptIdForStatus}/status`, 'PUT', { status, notes });
    closeModal('statusModal');
    if (res.success) { showToast(`Status updated to "${status}"`, 'success'); loadAppointments(); }
    else             { showToast(res.message||'Update failed', 'error'); }
}
async function quickUpdateStatus(apptId, status) {
    const res = await apiCall(`/appointments/${apptId}/status`, 'PUT', { status });
    if (res.success) { showToast(`Appointment ${status}`, 'success'); loadDoctorAppointments(); }
    else             { showToast(res.message||'Update failed', 'error'); }
}
function openReminderModal(apptId) {
    currentApptIdForReminder = apptId;
    document.getElementById('reminderText').value = 'Dear Patient, this is a reminder for your upcoming appointment. Please arrive 15 minutes early and bring all relevant medical documents.';
    hideMsg('reminderMsg');
    document.getElementById('sendReminderBtn').onclick = () => sendReminder();
    openModal('reminderModal');
}
async function sendReminder() {
    const message = document.getElementById('reminderText').value.trim();
    if (!message) { showMsg('reminderMsg','Please enter a reminder message','error'); return; }
    const res = await apiCall(`/appointments/${currentApptIdForReminder}/reminder`, 'POST', { message });
    if (res.success) { showMsg('reminderMsg','✓ Reminder sent successfully!','success'); showToast('Reminder sent!','success'); setTimeout(() => closeModal('reminderModal'), 1500); }
    else             { showMsg('reminderMsg', res.message||'Failed to send reminder','error'); }
}
function clearApptForm() {
    ['apptPatient','apptDoctor','apptDate','apptTime','apptReason'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
}

// ============================================================
// PDF RECEIPT
// ============================================================
function showAppointmentPDF(appt) {
    if (typeof appt === 'string') { try { appt = JSON.parse(appt); } catch(e) { return; } }
    currentPdfData = appt;
    const receiptId = `APT-${Date.now().toString().slice(-6)}`;
    document.getElementById('pdfContent').innerHTML = `
        <div class="pdf-header"><h2><i class="fas fa-heartbeat"></i> MediCare Pro</h2><p>Hospital Management System · Appointment Receipt</p></div>
        <div class="pdf-receipt-id">Receipt ID: <span>${receiptId}</span></div>
        <div class="pdf-row"><span class="pdf-key">Patient Name</span><span class="pdf-val">${appt.patient_name||'—'}</span></div>
        <div class="pdf-row"><span class="pdf-key">Doctor Name</span><span class="pdf-val">Dr. ${appt.doctor_name||'—'}</span></div>
        <div class="pdf-row"><span class="pdf-key">Specialization</span><span class="pdf-val">${appt.specialization||'—'}</span></div>
        <div class="pdf-row"><span class="pdf-key">Appointment Date</span><span class="pdf-val">${appt.appointment_date||'—'}</span></div>
        <div class="pdf-row"><span class="pdf-key">Appointment Time</span><span class="pdf-val">${appt.appointment_time||'—'}</span></div>
        <div class="pdf-row"><span class="pdf-key">Reason for Visit</span><span class="pdf-val">${appt.reason||'—'}</span></div>
        <div class="pdf-row"><span class="pdf-key">Status</span><span class="pdf-val">${(appt.status||'initiated').toUpperCase()}</span></div>
        <div class="pdf-footer">Generated on ${new Date().toLocaleString()} · MediCare Pro Hospital Management System<br>This is a computer-generated receipt and does not require a signature.</div>`;
    openModal('pdfModal');
}
function downloadPDF() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const a   = currentPdfData;
    const receiptId = `APT-${Date.now().toString().slice(-6)}`;
    doc.setFillColor(13,45,94); doc.rect(0,0,210,40,'F');
    doc.setTextColor(255,255,255); doc.setFontSize(22); doc.setFont('helvetica','bold'); doc.text('MediCare Pro',20,22);
    doc.setFontSize(11); doc.setFont('helvetica','normal'); doc.text('Hospital Management System',20,31);
    doc.setTextColor(100,100,100); doc.setFontSize(11);
    doc.text(`Receipt ID: ${receiptId}`,20,52); doc.text(`Generated: ${new Date().toLocaleString()}`,20,60);
    doc.setDrawColor(26,111,181); doc.setLineWidth(0.8); doc.line(20,65,190,65);
    doc.setTextColor(26,111,181); doc.setFontSize(16); doc.setFont('helvetica','bold'); doc.text('APPOINTMENT RECEIPT',105,76,{align:'center'});
    doc.setFontSize(11);
    const fields = [['Patient Name',a.patient_name||'—'],['Doctor Name',`Dr. ${a.doctor_name||'—'}`],['Specialization',a.specialization||'—'],['Appointment Date',a.appointment_date||'—'],['Appointment Time',a.appointment_time||'—'],['Reason for Visit',a.reason||'—'],['Status',(a.status||'initiated').toUpperCase()]];
    let y = 90;
    fields.forEach(([key,val]) => {
        doc.setFillColor(248,250,252); doc.rect(20,y-5,170,12,'F');
        doc.setTextColor(80,80,100); doc.setFont('helvetica','bold'); doc.text(key+':',24,y+2);
        doc.setTextColor(30,30,50); doc.setFont('helvetica','normal'); doc.text(String(val),90,y+2);
        y += 15;
    });
    doc.setFillColor(13,45,94); doc.rect(0,275,210,22,'F');
    doc.setTextColor(200,210,230); doc.setFontSize(9);
    doc.text('This is a computer-generated receipt · MediCare Pro Hospital Management System',105,285,{align:'center'});
    doc.save(`Appointment_Receipt_${receiptId}.pdf`);
    showToast('PDF downloaded!','success');
}

// ============================================================
// INIT ON DOM LOAD
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
    setDashDate();
    const dateInput = document.getElementById('apptDate');
    if (dateInput) dateInput.setAttribute('min', new Date().toISOString().split('T')[0]);

    // Restore session on refresh — FIX #4: always go to Dashboard
    const saved = localStorage.getItem('medicare_user');
    if (saved) {
        try {
            currentUser = JSON.parse(saved);
            initDashboard();  // always opens Dashboard, not last view
        } catch(e) {
            localStorage.removeItem('medicare_user');
            document.getElementById('loginPage').classList.add('active');
        }
    } else {
        document.getElementById('loginPage').classList.add('active');
    }
});
