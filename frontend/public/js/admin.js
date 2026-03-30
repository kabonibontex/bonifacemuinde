let adminPageInitialized = false;
let editingDriverId = null;
let editAdminPassword = '';
let editingAdminId = null;
let editAdminApprovalPassword = '';
let isMainAdmin = false;
let editingCustomerId = null;
let editCustomerAdminPassword = '';
let reassignShipmentId = null;
let reassignAdminPassword = '';
let editingTruckId = null;
let editTruckAdminPassword = '';
let driverPaymentsSyncTimer = null;
let driverPaymentsSyncInFlight = false;
let contactMessagesSyncTimer = null;
let contactMessagesSyncInFlight = false;
let contactMessagesCache = [];
let currentReportData = null;
const DRIVER_MONTHLY_PAY = 30000;
const DRIVER_DAILY_ALLOWANCE = 1000;
const ADMIN_SECTIONS = [
    'dashboard',
    'admins',
    'add-admin',
    'edit-admin',
    'drivers',
    'add-driver',
    'customers',
    'edit-customer',
    'shipments',
    'reassign-shipment',
    'trucks',
    'assignments',
    'payments',
    'codes',
    'contact-messages',
    'reports'
];

function getItemTimestamp(item) {
    const raw = item?.updatedAt
        ?? item?.lastUpdatedAt
        ?? item?.modifiedAt
        ?? item?.createdAt
        ?? item?.createdOn
        ?? item?.timestamp
        ?? item?.paymentDate
        ?? item?.sentAt
        ?? item?.lastTriedAt
        ?? item?.receivedAt
        ?? 0;
    const time = new Date(raw).getTime();
    return Number.isNaN(time) ? 0 : time;
}

function sortByLatest(items) {
    return [...items].sort((a, b) => getItemTimestamp(b) - getItemTimestamp(a));
}

function getAdminSectionFromPath() {
    const params = new URLSearchParams(window.location.search);
    const querySection = (params.get('section') || '').toLowerCase();
    if (ADMIN_SECTIONS.includes(querySection)) return querySection;

    const hashSection = (window.location.hash || '').replace('#', '').toLowerCase();
    if (ADMIN_SECTIONS.includes(hashSection)) return hashSection;

    return 'dashboard';
}

function setAdminSectionInUrl(section) {
    const url = new URL(window.location.href);
    url.searchParams.set('section', section);
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
}

function setupMobileSidebar() {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) {
        return;
    }

    let overlay = document.querySelector('.sidebar-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'sidebar-overlay';
        document.body.appendChild(overlay);
    }

    document.body.classList.remove('sidebar-collapsed');
    sidebar.classList.remove('active');
    document.querySelectorAll('.dashboard-header > i.fa-bars, .dashboard-header > i.fas.fa-bars, .dashboard-header .mobile-menu-btn:not(#global-sidebar-toggle)').forEach((el) => {
        el.remove();
    });

    let menuButton = document.getElementById('global-sidebar-toggle');
    if (!menuButton) {
        menuButton = document.createElement('button');
        menuButton.type = 'button';
        menuButton.className = 'mobile-menu-btn';
        menuButton.id = 'global-sidebar-toggle';
        menuButton.setAttribute('aria-label', 'Toggle menu');
        menuButton.innerHTML = '<i class="fas fa-bars"></i>';
    }

    const header = document.querySelector('.dashboard-header');
    if (header && !header.contains(menuButton)) {
        header.insertBefore(menuButton, header.firstChild);
    }

    header?.querySelectorAll('button, i.fas.fa-bars, i.fa-bars').forEach((el) => {
        if (el === menuButton) {
            return;
        }
        if (menuButton && menuButton.contains(el)) {
            return;
        }
        if (el.tagName === 'BUTTON') {
            if (el.id === 'global-sidebar-toggle') {
                return;
            }
            if (el.querySelector('i.fas.fa-bars, i.fa-bars')) {
                el.remove();
            }
            return;
        }
        if (el.tagName === 'I') {
            el.remove();
        }
    });

    window.closeMobileSidebar = function closeMobileSidebar() {
        sidebar.classList.remove('active');
        overlay.classList.remove('active');
    };

    window.toggleMobileSidebar = function toggleMobileSidebar() {
        if (window.innerWidth <= 768) {
            if (sidebar.classList.contains('active')) {
                window.closeMobileSidebar();
            } else {
                sidebar.classList.add('active');
                overlay.classList.add('active');
            }
            return;
        }
        document.body.classList.toggle('sidebar-collapsed');
    };

    menuButton.onclick = (event) => {
        event.preventDefault();
        window.toggleMobileSidebar();
    };
    overlay.onclick = window.closeMobileSidebar;

    window.addEventListener('resize', () => {
        if (window.innerWidth > 768) {
            window.closeMobileSidebar();
        }
    });
}

// Check authentication
function initializeAdminPage() {
    if (adminPageInitialized) {
        return;
    }
    adminPageInitialized = true;

    if (!api.isAuthenticated() || api.getCurrentUser()?.role !== 'ADMIN') {
        window.location.href = '/login';
        return;
    }

    setupMobileSidebar();

    loadAdminData();
    setupProfileModal();

    const currentSection = getAdminSectionFromPath();
    showSection(currentSection);
    loadSectionData(currentSection);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeAdminPage);
} else {
    initializeAdminPage();
}

// Load admin info
function loadAdminData() {
    const user = api.getCurrentUser();
    if (user) {
        document.getElementById('adminName').textContent = user.fullName;
        document.getElementById('welcomeAdmin').textContent = user.fullName;
        applyAvatarToElement(document.getElementById('adminAvatar'), user.avatarBase64, user.fullName);
    }
}

let profileAvatarBase64 = '';

function setupProfileModal(retryCount = 0) {
    const avatar = document.getElementById('adminAvatar');
    const modal = document.getElementById('profileModal');
    if (!avatar || !modal) {
        if (retryCount < 5) {
            setTimeout(() => setupProfileModal(retryCount + 1), 250);
        }
        return;
    }

    if (modal.dataset.profileBound === 'true') {
        return;
    }
    modal.dataset.profileBound = 'true';

    const avatarSelector = '#adminAvatar, .user-avatar.is-clickable';

    document.addEventListener('click', (event) => {
        const target = event.target;
        if (target && target.closest && target.closest(avatarSelector)) {
            event.preventDefault();
            openProfileModal();
        }
    });

    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') {
            return;
        }
        const target = event.target;
        if (target && target.closest && target.closest(avatarSelector)) {
            event.preventDefault();
            openProfileModal();
        }
    });

    document.addEventListener('submit', (event) => {
        if (event.target && event.target.id === 'profileForm') {
            saveProfile(event);
        }
        if (event.target && event.target.id === 'profilePasswordForm') {
            changeProfilePassword(event);
        }
    });

    avatar.addEventListener('click', openProfileModal);
    avatar.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openProfileModal();
        }
    });

    window.addEventListener('click', (event) => {
        if (event.target === modal) {
            closeProfileModal();
        }
    });

    const fileInput = document.getElementById('profileAvatarInput');
    if (fileInput) {
        fileInput.addEventListener('change', handleProfileAvatarChange);
    }

    const profileForm = document.getElementById('profileForm');
    if (profileForm) {
        profileForm.addEventListener('submit', saveProfile);
    }

    const passwordForm = document.getElementById('profilePasswordForm');
    if (passwordForm) {
        passwordForm.addEventListener('submit', changeProfilePassword);
    }
}

async function openProfileModal() {
    const modal = document.getElementById('profileModal');
    if (!modal) {
        return;
    }
    modal.classList.add('active');
    await loadProfileDetails();
}

function closeProfileModal() {
    const modal = document.getElementById('profileModal');
    if (modal) {
        modal.classList.remove('active');
    }
}

function handleProfileAvatarChange(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) {
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        profileAvatarBase64 = reader.result;
        applyAvatarToElement(document.getElementById('profileAvatarPreview'), profileAvatarBase64, getProfileFallbackName());
    };
    reader.readAsDataURL(file);
}

function clearProfileAvatar() {
    profileAvatarBase64 = '';
    const input = document.getElementById('profileAvatarInput');
    if (input) {
        input.value = '';
    }
    applyAvatarToElement(document.getElementById('profileAvatarPreview'), '', getProfileFallbackName());
}

function getProfileFallbackName() {
    const nameInput = document.getElementById('profileFullName');
    return nameInput && nameInput.value ? nameInput.value : api.getCurrentUser()?.fullName || 'A';
}

async function loadProfileDetails() {
    try {
        const response = await profileService.getProfile();
        const data = response && response.success ? response.data : null;
        const user = data || api.getCurrentUser();
        if (!user) {
            return;
        }

        document.getElementById('profileFullName').value = user.fullName || '';
        document.getElementById('profileEmail').value = user.email || '';
        document.getElementById('profilePhone').value = user.phoneNumber || '';
        profileAvatarBase64 = user.avatarBase64 || '';
        applyAvatarToElement(document.getElementById('profileAvatarPreview'), profileAvatarBase64, user.fullName || 'A');
    } catch (error) {
        showToast(error.message || 'Failed to load profile', 'error');
    }
}

async function saveProfile(event) {
    event.preventDefault();
    const payload = {
        fullName: document.getElementById('profileFullName').value.trim(),
        email: document.getElementById('profileEmail').value.trim(),
        phoneNumber: document.getElementById('profilePhone').value.trim(),
        avatarBase64: profileAvatarBase64 || ''
    };

    try {
        const response = await profileService.updateProfile(payload);
        const success = response?.success !== false;
        const responseData = response?.data ?? response;
        const resolvedProfile = responseData || payload;
        if (success) {
            const updated = updateStoredUser({
                fullName: resolvedProfile.fullName ?? payload.fullName,
                email: resolvedProfile.email ?? payload.email,
                phoneNumber: resolvedProfile.phoneNumber ?? payload.phoneNumber,
                avatarBase64: resolvedProfile.avatarBase64 ?? payload.avatarBase64
            });
            if (updated) {
                document.getElementById('adminName').textContent = updated.fullName || 'Admin';
                document.getElementById('welcomeAdmin').textContent = updated.fullName || 'Admin';
                applyAvatarToElement(document.getElementById('adminAvatar'), updated.avatarBase64, updated.fullName);
            }
            applyAvatarToElement(
                document.getElementById('profileAvatarPreview'),
                resolvedProfile.avatarBase64 ?? payload.avatarBase64,
                resolvedProfile.fullName ?? payload.fullName
            );
            showToast('Profile updated successfully', 'success');
        } else {
            showToast(response?.message || 'Failed to update profile', 'error');
        }
    } catch (error) {
        showToast(error.message || 'Failed to update profile', 'error');
    }
}

async function changeProfilePassword(event) {
    event.preventDefault();
    const currentPassword = document.getElementById('profileCurrentPassword').value;
    const newPassword = document.getElementById('profileNewPassword').value;
    const confirmPassword = document.getElementById('profileConfirmPassword').value;

    if (newPassword !== confirmPassword) {
        showToast('New passwords do not match', 'warning');
        return;
    }

    try {
        const response = await profileService.changePassword({
            currentPassword,
            newPassword
        });
        if (response && response.success) {
            document.getElementById('profilePasswordForm').reset();
            showToast('Password updated successfully', 'success');
        } else {
            showToast(response?.message || 'Failed to update password', 'error');
        }
    } catch (error) {
        showToast(error.message || 'Failed to update password', 'error');
    }
}

window.openProfileModal = openProfileModal;
window.closeProfileModal = closeProfileModal;
window.clearProfileAvatar = clearProfileAvatar;
window.saveProfile = saveProfile;
window.changeProfilePassword = changeProfilePassword;

// Show different sections
function showSection(section) {
    const safeSection = ADMIN_SECTIONS.includes(section) ? section : 'dashboard';

    document.querySelectorAll('.sidebar-menu a').forEach(link => {
        link.classList.remove('active');
    });
    const activeLink = document.querySelector(`.sidebar-menu a[data-section="${safeSection}"]`);
    if (activeLink) {
        activeLink.classList.add('active');
    }
    
    document.querySelectorAll('.dashboard-section').forEach(s => {
        s.classList.remove('active');
    });
    
    const sectionEl = document.getElementById(`${safeSection}-section`);
    if (sectionEl) {
        sectionEl.classList.add('active');
    }
}

function navigateToAdminSection(section) {
    const safeSection = ADMIN_SECTIONS.includes(section) ? section : 'dashboard';
    setAdminSectionInUrl(safeSection);
    showSection(safeSection);
    loadSectionData(safeSection);
    window.location.hash = safeSection;
    return false;
}

function loadSectionData(section) {
    if (section !== 'drivers') {
        stopDriverPaymentsAutoSync();
    }
    if (section !== 'contact-messages') {
        stopContactMessagesAutoSync();
    }

    switch(section) {
        case 'dashboard':
            loadDashboardStats();
            loadRecentShipments();
            loadAssignedShipments();
            break;
        case 'admins':
            loadAdmins();
            break;
        case 'add-admin':
            if (!isMainAdmin) {
                showToast('Only the main admin can manage admin accounts', 'warning');
                navigateToAdminSection('admins');
                return;
            }
            setAddAdminMode();
            break;
        case 'edit-admin':
            break;
        case 'drivers':
            loadDrivers();
            startDriverPaymentsAutoSync();
            break;
        case 'add-driver':
            if (!editingDriverId) {
                setAddDriverMode();
            }
            break;
        case 'trucks':
            loadTrucks();
            break;
        case 'customers':
            loadCustomers();
            break;
        case 'edit-customer':
            break;
        case 'shipments':
            loadShipmentManagement();
            break;
        case 'reassign-shipment':
            if (reassignShipmentId) {
                document.getElementById('reassignShipmentId').value = reassignShipmentId;
            }
            loadReassignOptions();
            break;
        case 'assignments':
            loadAssignmentData();
            break;
        case 'payments':
            loadPendingPayments();
            break;
        case 'codes':
            loadCodeShipments();
            break;
        case 'contact-messages':
            loadContactMessages();
            startContactMessagesAutoSync();
            break;
        case 'reports':
            generateReport('daily');
            break;
    }
}

function startDriverPaymentsAutoSync() {
    if (driverPaymentsSyncTimer) {
        return;
    }

    driverPaymentsSyncTimer = setInterval(async () => {
        if (driverPaymentsSyncInFlight) {
            return;
        }
        const driversSection = document.getElementById('drivers-section');
        if (!driversSection || !driversSection.classList.contains('active')) {
            return;
        }

        driverPaymentsSyncInFlight = true;
        try {
            await loadDrivers();
        } finally {
            driverPaymentsSyncInFlight = false;
        }
    }, 15000);
}

function stopDriverPaymentsAutoSync() {
    if (!driverPaymentsSyncTimer) {
        return;
    }
    clearInterval(driverPaymentsSyncTimer);
    driverPaymentsSyncTimer = null;
}

function startContactMessagesAutoSync() {
    if (contactMessagesSyncTimer) {
        return;
    }

    contactMessagesSyncTimer = setInterval(async () => {
        if (contactMessagesSyncInFlight) {
            return;
        }
        const section = document.getElementById('contact-messages-section');
        if (!section || !section.classList.contains('active')) {
            return;
        }

        contactMessagesSyncInFlight = true;
        try {
            await loadContactMessages();
        } finally {
            contactMessagesSyncInFlight = false;
        }
    }, 10000);
}

function stopContactMessagesAutoSync() {
    if (!contactMessagesSyncTimer) {
        return;
    }
    clearInterval(contactMessagesSyncTimer);
    contactMessagesSyncTimer = null;
}

async function loadShipmentManagement() {
    try {
        const response = await api.get('/admin/shipments/management');
        const tbody = document.getElementById('shipmentManagementBody');
        if (!tbody) return;

        if (response.success && Array.isArray(response.data) && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            tbody.innerHTML = sorted.map(row => {
                const assignmentStatus = row.assignmentStatus
                    || ((row.driverName && row.driverName !== '-') || (row.plateNumber && row.plateNumber !== '-')
                        ? 'Assigned'
                        : 'Not assigned');
                const shipmentStatus = String(row.shipmentStatus || '').toUpperCase() || 'PENDING';
                return `
                <tr>
                    <td>${row.shipmentId || '-'}</td>
                    <td>${row.customerName || '-'}</td>
                    <td>${row.plateNumber || '-'}</td>
                    <td>${row.driverName || '-'}</td>
                    <td><span class="badge ${assignmentStatus === 'Assigned' ? 'badge-success' : 'badge-warning'}">${assignmentStatus}</span></td>
                    <td>${row.containerNumber || '-'}</td>
                    <td><span class="badge badge-${getStatusClass(shipmentStatus)}">${formatShipmentStatus(shipmentStatus)}</span></td>
                    <td><span class="badge ${row.payment === 'Paid' ? 'badge-success' : 'badge-warning'}">${row.payment || 'Pending'}</span></td>
                    <td>
                        <button class="btn btn-small" onclick="openReassignShipment('${row.shipmentId}')">
                            <i class="fas fa-exchange-alt"></i>
                        </button>
                        <button class="btn btn-danger btn-small" onclick="removeShipmentAssignment('${row.shipmentId}')">
                            <i class="fas fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `;
            }).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="9" class="text-center">No shipments found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading shipment management:', error);
    }
}

async function openReassignShipment(shipmentId) {
    const adminPassword = window.prompt('Enter admin password to re-assign this shipment:');
    if (adminPassword === null) return;
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        await api.post('/admin/verify-password', { password: adminPassword.trim() });
    } catch (error) {
        showToast('Wrong password', 'error');
        navigateToAdminSection('shipments');
        return;
    }

    reassignShipmentId = shipmentId;
    reassignAdminPassword = adminPassword.trim();
    document.getElementById('reassignShipmentId').value = shipmentId;
    navigateToAdminSection('reassign-shipment');
}

async function loadReassignOptions() {
    try {
        const [driversResponse, trucksResponse] = await Promise.all([
            api.get('/admin/drivers/available'),
            api.get('/admin/trucks/available')
        ]);

        const driverSelect = document.getElementById('reassignDriverSelect');
        const truckSelect = document.getElementById('reassignTruckSelect');
        if (driverSelect) {
            if (driversResponse.success && Array.isArray(driversResponse.data) && driversResponse.data.length > 0) {
                driverSelect.innerHTML = '<option value="">Choose driver...</option>' +
                    driversResponse.data.map(d => `<option value="${d.driverId}">${d.name}</option>`).join('');
            } else {
                driverSelect.innerHTML = '<option value="">Choose driver...</option>';
            }
        }
        if (truckSelect) {
            if (trucksResponse.success && Array.isArray(trucksResponse.data) && trucksResponse.data.length > 0) {
                truckSelect.innerHTML = '<option value="">Choose truck...</option>' +
                    trucksResponse.data.map(t => `<option value="${t.truckId}">${t.plateNumber}</option>`).join('');
            } else {
                truckSelect.innerHTML = '<option value="">Choose truck...</option>';
            }
        }
    } catch (error) {
        console.error('Error loading reassign options:', error);
    }
}

async function reassignShipment(event) {
    event.preventDefault();
    if (!reassignShipmentId) {
        showToast('Shipment context missing', 'error');
        navigateToAdminSection('shipments');
        return;
    }

    const driverId = document.getElementById('reassignDriverSelect').value;
    const truckId = document.getElementById('reassignTruckSelect').value;
    if (!driverId || !truckId) {
        showToast('Select both driver and truck', 'error');
        return;
    }

    try {
        const response = await api.put(`/admin/shipments/${reassignShipmentId}/reassign`, {
            adminPassword: reassignAdminPassword,
            driverId,
            truckId
        });
        if (response.success) {
            showToast('Shipment reassigned successfully', 'success');
            document.getElementById('reassignShipmentForm').reset();
            reassignShipmentId = null;
            reassignAdminPassword = '';
            navigateToAdminSection('shipments');
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function removeShipmentAssignment(shipmentId) {
    const adminPassword = window.prompt('Enter admin password to remove this shipment assignment:');
    if (adminPassword === null) return;
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.post(`/admin/shipments/${shipmentId}/unassign`, {
            password: adminPassword.trim()
        });
        if (response.success) {
            showToast('Shipment assignment removed successfully', 'success');
            navigateToAdminSection('shipments');
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

function setAddAdminMode() {
    editingAdminId = null;
    editAdminApprovalPassword = '';
    const form = document.getElementById('addAdminForm');
    if (form) {
        form.reset();
    }
}

async function loadAdmins() {
    try {
        const response = await api.get('/admin/admins');
        const tbody = document.getElementById('adminsBody');
        if (!tbody) {
            return;
        }

        if (response.success && Array.isArray(response.data) && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            const currentAdminId = api.getCurrentUser()?.userId || '';
            const currentAdminUsername = api.getCurrentUser()?.username || '';
            const mainAdminRecord = response.data.find(admin =>
                admin.userId === currentAdminId
                && admin.username
                && admin.username.toLowerCase() === 'bonny'
            );
            isMainAdmin = currentAdminUsername.toLowerCase() === 'bonny' || !!mainAdminRecord;

            const addButton = document.getElementById('addAdminButton');
            if (addButton) {
                addButton.classList.toggle('is-hidden', !isMainAdmin);
            }

            const usernameHeader = document.getElementById('adminsUsernameHeader');
            if (usernameHeader) {
                usernameHeader.classList.toggle('is-hidden', !isMainAdmin);
            }

            const actionsHeader = document.getElementById('adminsActionsHeader');
            if (actionsHeader) {
                actionsHeader.classList.toggle('is-hidden', !isMainAdmin);
            }

            tbody.innerHTML = sorted.map(admin => {
                const createdAt = admin.createdAt ? new Date(admin.createdAt).toLocaleString() : '-';
                const showActions = isMainAdmin;
                const isSelf = admin.userId === currentAdminId;
                const canEdit = showActions;
                const canManage = showActions && !isSelf;
                const toggleLabel = admin.active ? 'Deactivate' : 'Activate';
                const toggleIcon = admin.active ? 'fa-ban' : 'fa-check';
                const toggleClass = admin.active ? 'btn-danger' : 'btn-success';
                return `
                <tr class="${admin.active ? '' : 'admin-row-inactive'}">
                    <td>${escapeHtml(admin.userId || '-')}</td>
                    <td>${escapeHtml(admin.fullName || '-')}</td>
                    <td class="admin-username-cell ${isMainAdmin ? '' : 'is-hidden'}">${escapeHtml(admin.username || '-')}</td>
                    <td>${escapeHtml(admin.createdByName || 'System')}</td>
                    <td>${escapeHtml(admin.email || '-')}</td>
                    <td>${escapeHtml(admin.phoneNumber || '-')}</td>
                    <td><span class="badge ${admin.active ? 'badge-success' : 'badge-warning'}">${admin.active ? 'Active' : 'Inactive'}</span></td>
                    <td>${escapeHtml(createdAt)}</td>
                    <td class="table-actions admin-actions-cell ${showActions ? '' : 'is-hidden'}">
                        ${canEdit ? `
                        <button class="btn btn-small" onclick="editAdmin('${admin.userId}')">
                            <i class="fas fa-edit"></i>
                        </button>` : ''}
                        ${canManage ? `
                        <button class="btn ${toggleClass} btn-small" onclick="toggleAdminStatus('${admin.userId}', ${admin.active ? 'false' : 'true'})" title="${toggleLabel}">
                            <i class="fas ${toggleIcon}"></i>
                        </button>
                        <button class="btn btn-danger btn-small" onclick="deleteAdmin('${admin.userId}')">
                            <i class="fas fa-trash"></i>
                        </button>` : `
                        <span class="text-muted">-</span>`}
                    </td>
                </tr>
            `;
            }).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="9" class="text-center">No admins found</td></tr>';
        }
    } catch (error) {
        showToast(error.message || 'Failed to load admins', 'error');
    }
}

async function addAdmin(event) {
    event.preventDefault();

    if (!isMainAdmin) {
        showToast('Only the main admin can manage admin accounts', 'warning');
        navigateToAdminSection('admins');
        return;
    }

    const password = document.getElementById('adminPassword').value;
    const confirmPassword = document.getElementById('adminPasswordConfirm').value;
    if (password !== confirmPassword) {
        showToast('Passwords do not match', 'warning');
        return;
    }

    const payload = {
        adminPassword: document.getElementById('adminApprovalPassword').value.trim(),
        username: document.getElementById('adminUsername').value.trim(),
        fullName: document.getElementById('adminFullName').value.trim(),
        email: document.getElementById('adminEmail').value.trim(),
        phoneNumber: document.getElementById('adminPhone').value.trim(),
        password
    };

    if (!payload.adminPassword) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.post('/admin/admins', payload);
        if (response.success) {
            showToast('Admin created successfully', 'success');
            setAddAdminMode();
            navigateToAdminSection('admins');
            loadAdmins();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function editAdmin(adminId) {
    if (!isMainAdmin) {
        showToast('Only the main admin can manage admin accounts', 'warning');
        return;
    }

    const currentAdminId = api.getCurrentUser()?.userId || '';

    const adminPassword = window.prompt('Enter admin password to edit this admin:');
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.get('/admin/admins');
        if (!response.success || !Array.isArray(response.data)) {
            showToast('Unable to load admin details', 'error');
            return;
        }

        const admin = response.data.find(item => item.userId === adminId);
        if (!admin) {
            showToast('Admin not found', 'error');
            return;
        }

        editingAdminId = adminId;
        editAdminApprovalPassword = adminPassword.trim();
        document.getElementById('editAdminUsername').value = admin.username || '';
        document.getElementById('editAdminFullName').value = admin.fullName || '';
        document.getElementById('editAdminEmail').value = admin.email || '';
        document.getElementById('editAdminPhone').value = admin.phoneNumber || '';
        document.getElementById('editAdminActive').value = admin.active ? 'true' : 'false';
        document.getElementById('editAdminActive').disabled = admin.userId === currentAdminId;
        document.getElementById('editAdminPassword').value = '';
        document.getElementById('editAdminApprovalPassword').value = editAdminApprovalPassword;
        navigateToAdminSection('edit-admin');
    } catch (error) {
        showToast(error.message || 'Failed to load admin details', 'error');
    }
}

async function updateAdmin(event) {
    event.preventDefault();
    if (!isMainAdmin) {
        showToast('Only the main admin can manage admin accounts', 'warning');
        navigateToAdminSection('admins');
        return;
    }

    if (!editingAdminId) {
        showToast('Admin context missing', 'error');
        navigateToAdminSection('admins');
        return;
    }

    const payload = {
        adminPassword: document.getElementById('editAdminApprovalPassword').value.trim(),
        fullName: document.getElementById('editAdminFullName').value.trim(),
        email: document.getElementById('editAdminEmail').value.trim(),
        phoneNumber: document.getElementById('editAdminPhone').value.trim(),
        active: document.getElementById('editAdminActive').value === 'true'
    };

    const newPassword = document.getElementById('editAdminPassword').value;
    if (newPassword) {
        payload.password = newPassword;
    }

    if (!payload.adminPassword) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.put(`/admin/admins/${editingAdminId}`, payload);
        if (response.success) {
            showToast('Admin updated successfully', 'success');
            document.getElementById('editAdminForm').reset();
            editingAdminId = null;
            editAdminApprovalPassword = '';
            navigateToAdminSection('admins');
            loadAdmins();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function toggleAdminStatus(adminId, nextActive) {
    if (!isMainAdmin) {
        showToast('Only the main admin can manage admin accounts', 'warning');
        return;
    }
    const currentAdminId = api.getCurrentUser()?.userId || '';
    if (adminId === currentAdminId) {
        showToast('Main admin cannot change their own activation status', 'warning');
        return;
    }

    const adminPassword = window.prompt(`Enter admin password to ${nextActive ? 'activate' : 'deactivate'} this admin:`);
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.put(`/admin/admins/${adminId}`, {
            adminPassword: adminPassword.trim(),
            active: nextActive
        });
        if (response.success) {
            showToast(`Admin ${nextActive ? 'activated' : 'deactivated'} successfully`, 'success');
            loadAdmins();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function deleteAdmin(adminId) {
    if (!isMainAdmin) {
        showToast('Only the main admin can manage admin accounts', 'warning');
        return;
    }
    const currentAdminId = api.getCurrentUser()?.userId || '';
    if (adminId === currentAdminId) {
        showToast('Main admin cannot delete their own account', 'warning');
        return;
    }

    const confirmed = window.confirm('Are you sure you want to delete this admin?');
    if (!confirmed) {
        return;
    }

    const adminPassword = window.prompt('Enter admin password to confirm deletion:');
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.delete(`/admin/admins/${adminId}`, {
            password: adminPassword.trim()
        });
        if (response.success) {
            showToast('Admin deleted successfully', 'success');
            loadAdmins();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function loadCustomers() {
    try {
        const response = await api.get('/admin/customers');
        const tbody = document.getElementById('customersBody');

        if (response.success && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            tbody.innerHTML = sorted.map(customer => `
                <tr>
                    <td>${customer.userId}</td>
                    <td>${customer.fullName}</td>
                    <td>${customer.username}</td>
                    <td>${customer.email || '-'}</td>
                    <td>${customer.phoneNumber || '-'}</td>
                    <td><span class="badge ${customer.active ? 'badge-success' : 'badge-warning'}">${customer.active ? 'Active' : 'Inactive'}</span></td>
                    <td>
                        <button class="btn btn-small" onclick="editCustomer('${customer.userId}')">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn ${customer.active ? 'btn-danger' : 'btn-success'} btn-small" onclick="toggleCustomerStatus('${customer.userId}', ${customer.active ? 'false' : 'true'})">
                            <i class="fas ${customer.active ? 'fa-ban' : 'fa-check'}"></i>
                        </button>
                        <button class="btn btn-danger btn-small" onclick="deleteCustomer('${customer.userId}')">
                            <i class="fas fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">No customers found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading customers:', error);
    }
}

function setAddDriverMode() {
    editingDriverId = null;
    editAdminPassword = '';
    const title = document.querySelector('#add-driver-section h2');
    const submitBtn = document.querySelector('#addDriverForm button[type="submit"]');
    if (title) title.textContent = 'Add New Driver';
    if (submitBtn) submitBtn.textContent = 'Add Driver';
}

function setEditDriverMode() {
    const title = document.querySelector('#add-driver-section h2');
    const submitBtn = document.querySelector('#addDriverForm button[type="submit"]');
    if (title) title.textContent = 'Edit Driver';
    if (submitBtn) submitBtn.textContent = 'Update Driver';
}

function setAddTruckMode() {
    editingTruckId = null;
    editTruckAdminPassword = '';
    const modal = document.getElementById('truckModal');
    const title = modal ? modal.querySelector('h2') : null;
    const submitBtn = document.querySelector('#addTruckForm button[type="submit"]');
    if (title) title.textContent = 'Add New Truck';
    if (submitBtn) submitBtn.textContent = 'Add Truck';
}

function setEditTruckMode() {
    const modal = document.getElementById('truckModal');
    const title = modal ? modal.querySelector('h2') : null;
    const submitBtn = document.querySelector('#addTruckForm button[type="submit"]');
    if (title) title.textContent = 'Edit Truck';
    if (submitBtn) submitBtn.textContent = 'Update Truck';
}

// Load dashboard stats
async function loadDashboardStats() {
    try {
        const [statsResponse, driversResponse, unpaidResponse, availableTrucksResponse] = await Promise.all([
            api.get('/public/statistics'),
            api.get('/admin/drivers'),
            api.get('/admin/shipments/unpaid'),
            api.get('/admin/trucks/available')
        ]);
        if (statsResponse.success) {
            const stats = statsResponse.data;
            document.getElementById('totalShipments').textContent = stats.totalShipments;
        }
        if (driversResponse.success && Array.isArray(driversResponse.data)) {
            document.getElementById('totalDrivers').textContent = driversResponse.data.length;
        }
        if (availableTrucksResponse.success && Array.isArray(availableTrucksResponse.data)) {
            document.getElementById('totalTrucks').textContent = availableTrucksResponse.data.length;
        } else {
            document.getElementById('totalTrucks').textContent = '0';
        }
        if (unpaidResponse.success && Array.isArray(unpaidResponse.data)) {
            document.getElementById('pendingPayments').textContent = unpaidResponse.data.length;
        } else {
            document.getElementById('pendingPayments').textContent = '0';
        }
    } catch (error) {
        console.error('Error loading stats:', error);
    }
}

// Load recent shipments
async function loadRecentShipments() {
    try {
        const response = await api.get('/admin/shipments/recent');
        const tbody = document.getElementById('recentShipmentsBody');
        
        if (response.success && response.data.length > 0) {
            const sorted = sortByLatest(response.data).slice(0, 5);
            tbody.innerHTML = sorted.map(shipment => `
                <tr>
                    <td>${shipment.shipmentId}</td>
                    <td>${shipment.containerNumber}</td>
                    <td>${shipment.originPort}</td>
                    <td>${shipment.destinationPort}</td>
                    <td><span class="badge ${shipment.driverId ? 'badge-info' : 'badge-warning'}">${shipment.driverId ? 'Assigned' : 'Pending'}</span></td>
                    <td><span class="badge badge-${getStatusClass(getRecentShipmentStatus(shipment))}">${formatShipmentStatus(getRecentShipmentStatus(shipment))}</span></td>
                    <td><span class="badge ${shipment.paymentConfirmed ? 'badge-success' : 'badge-warning'}">
                        ${shipment.paymentConfirmed ? 'Paid' : 'Pending'}
                    </span></td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">No shipments found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading shipments:', error);
    }
}

// Load drivers
async function loadDrivers() {
    try {
        const [response, assignedResponse] = await Promise.all([
            api.get('/admin/drivers'),
            api.get('/admin/shipments/assigned')
        ]);
        const tbody = document.getElementById('driversBody');
        const paymentsTbody = document.getElementById('driverPaymentsBody');
        const now = new Date();
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();
        const isPayDay = now.getDate() === 28;
        const formatAmount = (amount) => amount.toLocaleString('en-US');
        const assignedShipmentsByDriver = new Map();
        const driverEarningsUpdates = [];

        if (assignedResponse.success && Array.isArray(assignedResponse.data)) {
            assignedResponse.data.forEach((row) => {
                const driverId = row?.driverId ? String(row.driverId).trim() : '';
                const assignedAt = row?.assignedAt ? new Date(row.assignedAt) : null;

                if (!driverId || !assignedAt || Number.isNaN(assignedAt.getTime())) {
                    return;
                }
                if (assignedAt.getFullYear() !== currentYear || assignedAt.getMonth() !== currentMonth) {
                    return;
                }

                const shipmentId = row?.shipmentId ? String(row.shipmentId).trim() : '';
                if (!shipmentId) {
                    return;
                }
                if (!assignedShipmentsByDriver.has(driverId)) {
                    assignedShipmentsByDriver.set(driverId, new Set());
                }
                assignedShipmentsByDriver.get(driverId).add(shipmentId);
            });
        }
        
        if (response.success && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            tbody.innerHTML = sorted.map(driver => `
                <tr>
                    <td>${driver.driverId}</td>
                    <td>${driver.name}</td>
                    <td>${driver.username || '-'}</td>
                    <td>${driver.phoneNumber}</td>
                    <td>${driver.licenseNumber}</td>
                    <td><span class="badge badge-${getDriverStatusClass(driver.status)}">${driver.status}</span></td>
                    <td>
                        <button class="btn btn-small" onclick="editDriver('${driver.driverId}')">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn ${driver.status === 'OFF_DUTY' ? 'btn-success' : 'btn-danger'} btn-small" onclick="toggleDriverStatus('${driver.driverId}', '${driver.status}')">
                            <i class="fas ${driver.status === 'OFF_DUTY' ? 'fa-check' : 'fa-ban'}"></i>
                        </button>
                        <button class="btn btn-danger btn-small" onclick="deleteDriver('${driver.driverId}')">
                            <i class="fas fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `).join('');

            if (paymentsTbody) {
                const sortedPayments = sortByLatest(response.data);
                paymentsTbody.innerHTML = sortedPayments.map(driver => {
                    const assignedShipmentsSet = assignedShipmentsByDriver.get(driver.driverId) || new Set();
                    const assignedShipments = assignedShipmentsSet.size;
                    const totalAllowance = assignedShipments * DRIVER_DAILY_ALLOWANCE;
                    const monthlyPay = isPayDay ? DRIVER_MONTHLY_PAY : 0;
                    const monthlyPayDisplay = monthlyPay > 0 ? formatAmount(monthlyPay) : '-';
                    const totalPay = monthlyPay + totalAllowance;
                    driverEarningsUpdates.push({
                        driverId: driver.driverId,
                        totalEarned: totalPay,
                        monthlyPay,
                        allowance: totalAllowance,
                        totalPay,
                        assignedDays: assignedShipments,
                        paymentMonth: currentMonth + 1,
                        paymentYear: currentYear
                    });
                    return `
                    <tr>
                        <td>${driver.driverId}</td>
                        <td>${driver.name}</td>
                        <td>${driver.phoneNumber || '-'}</td>
                        <td>${driver.licenseNumber || '-'}</td>
                        <td>${monthlyPayDisplay}</td>
                        <td>${formatAmount(totalAllowance)}</td>
                        <td>${formatAmount(totalPay)}</td>
                    </tr>
                    `;
                }).join('');
            }

            if (driverEarningsUpdates.length > 0) {
                try {
                    await api.put('/admin/drivers/total-earned', driverEarningsUpdates);
                } catch (syncError) {
                    console.warn('Failed to sync driver total earnings:', syncError);
                }
            }
        } else {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">No drivers found</td></tr>';
            if (paymentsTbody) {
                paymentsTbody.innerHTML = '<tr><td colspan="7" class="text-center">No driver payments found</td></tr>';
            }
        }
    } catch (error) {
        console.error('Error loading drivers:', error);
        const paymentsTbody = document.getElementById('driverPaymentsBody');
        if (paymentsTbody) {
            paymentsTbody.innerHTML = '<tr><td colspan="7" class="text-center">Failed to load driver payments</td></tr>';
        }
    }
}

// Load trucks
async function loadTrucks() {
    try {
        const response = await api.get('/admin/trucks');
        const tbody = document.getElementById('trucksBody');
        
        if (response.success && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            tbody.innerHTML = sorted.map(truck => `
                <tr>
                    <td>${truck.truckId}</td>
                    <td>${truck.plateNumber}</td>
                    <td>${truck.capacity}</td>
                    <td>${truck.ownerCompany}</td>
                    <td><span class="badge badge-${getTruckStatusClass(truck.status)}">${truck.status}</span></td>
                    <td>
                        <button class="btn btn-small" onclick="editTruck('${truck.truckId}')">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn btn-danger btn-small" onclick="deleteTruck('${truck.truckId}')">
                            <i class="fas fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center">No trucks found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading trucks:', error);
    }
}

// Load pending shipments for assignment
async function loadPendingShipments() {
    try {
        const response = await api.get('/admin/shipments/pending');
        const select = document.getElementById('shipmentSelect');
        const codeSelect = document.getElementById('codeShipmentSelect');
        
        if (response.success && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            const options = sorted.map(s => 
                `<option value="${s.shipmentId}">${s.shipmentId} - ${s.containerNumber}</option>`
            ).join('');
            
            if (select) select.innerHTML = '<option value="">Choose shipment...</option>' + options;
            if (codeSelect) codeSelect.innerHTML = '<option value="">Choose shipment...</option>' + options;
        } else {
            if (select) select.innerHTML = '<option value="">Choose shipment...</option>';
            if (codeSelect) codeSelect.innerHTML = '<option value="">Choose shipment...</option>';
        }
    } catch (error) {
        console.error('Error loading pending shipments:', error);
    }
}

// Load available drivers
async function loadAvailableDrivers() {
    try {
        const response = await api.get('/admin/drivers/available');
        const select = document.getElementById('driverSelect');
        
        if (response.success && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            select.innerHTML = '<option value="">Choose driver...</option>' + 
                sorted.map(d => `<option value="${d.driverId}">${d.name}</option>`).join('');
        } else if (select) {
            select.innerHTML = '<option value="">Choose driver...</option>';
        }
    } catch (error) {
        console.error('Error loading drivers:', error);
    }
}

// Load available trucks
async function loadAvailableTrucks() {
    try {
        const response = await api.get('/admin/trucks/available');
        const select = document.getElementById('truckSelect');
        
        if (response.success && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            select.innerHTML = '<option value="">Choose truck...</option>' + 
                sorted.map(t => `<option value="${t.truckId}">${t.plateNumber}</option>`).join('');
        } else if (select) {
            select.innerHTML = '<option value="">Choose truck...</option>';
        }
    } catch (error) {
        console.error('Error loading trucks:', error);
    }
}

// Load assignment data
function loadAssignmentData() {
    loadPendingShipments();
    loadAvailableDrivers();
    loadAvailableTrucks();
}

// Load code shipments
async function loadCodeShipments() {
    try {
        const response = await api.get('/admin/shipments/not-delivered');
        const codeSelect = document.getElementById('codeShipmentSelect');
        if (!codeSelect) return;

        if (response.success && Array.isArray(response.data) && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            const options = sorted
                .filter(s => String(s?.status || '').toUpperCase() !== 'DELIVERED')
                .map(s => `<option value="${s.shipmentId}">${s.shipmentId} - ${s.containerNumber}</option>`)
                .join('');
            codeSelect.innerHTML = '<option value="">Choose shipment...</option>' + options;
        } else {
            codeSelect.innerHTML = '<option value="">Choose shipment...</option>';
        }
    } catch (error) {
        console.error('Error loading code shipments:', error);
    }
}

// Load pending payments
async function loadPendingPayments() {
    try {
        const response = await api.get('/admin/shipments/unpaid');
        const tbody = document.getElementById('paymentsBody');
        
        if (response.success && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            tbody.innerHTML = sorted.map(shipment => `
                <tr data-shipment-id="${shipment.shipmentId}">
                    <td>${shipment.shipmentId}</td>
                    <td>${shipment.shipper}</td>
                    <td>KES ${shipment.cost.toLocaleString()}</td>
                    <td>${new Date(shipment.createdAt).toLocaleDateString()}</td>
                    <td><span class="badge badge-warning payment-status-badge">Pending</span></td>
                    <td class="payment-action-cell">
                        <button class="btn btn-success btn-small" onclick="confirmPayment('${shipment.shipmentId}')">
                            Confirm Payment
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center">No pending payments</td></tr>';
        }
    } catch (error) {
        console.error('Error loading payments:', error);
    }
}

// Add driver
async function addDriver(event) {
    event.preventDefault();
    
    const driverData = {
        username: document.getElementById('driverUsername').value,
        name: document.getElementById('driverName').value,
        phoneNumber: document.getElementById('driverPhone').value,
        licenseNumber: document.getElementById('driverLicense').value,
        email: document.getElementById('driverEmail').value
    };
    
    try {
        const response = editingDriverId
            ? await api.put(`/admin/drivers/${editingDriverId}`, {
                ...driverData,
                adminPassword: editAdminPassword
              })
            : await api.post('/admin/drivers', driverData);
        if (response.success) {
            showToast(editingDriverId ? 'Driver info was successfully updated' : 'Driver added successfully', 'success');
            document.getElementById('addDriverForm').reset();
            setAddDriverMode();
            loadDrivers();
            loadDashboardStats();
            setTimeout(() => navigateToAdminSection('drivers'), 500);
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function loadContactMessages() {
    try {
        const [response] = await Promise.all([
            api.get('/admin/contact-messages'),
            loadFailedEmailNotifications()
        ]);
        const tbody = document.getElementById('contactMessagesBody');
        if (!tbody) return;
        contactMessagesCache = response.success && Array.isArray(response.data) ? sortByLatest(response.data) : [];

        if (response.success && Array.isArray(response.data) && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            tbody.innerHTML = sorted.map((entry) => {
                const statusMeta = getContactMessageStatusMeta(entry);
                return `
                <tr>
                    <td>
                        <button class="btn btn-small" onclick="openContactMessageDetails('${encodeURIComponent(entry.messageId || '')}')">
                            ${escapeHtml(trimText(entry.subject || 'No subject', 90))}
                        </button>
                    </td>
                    <td>${escapeHtml(trimText(formatContactSender(entry), 60))}</td>
                    <td>${entry.createdAt ? new Date(entry.createdAt).toLocaleString() : '-'}</td>
                    <td>
                        <span class="badge ${statusMeta.badgeClass}">
                            ${statusMeta.label}
                        </span>
                    </td>
                    <td>
                        <button class="btn btn-small" onclick="replyToContactMessage('${encodeURIComponent(entry.messageId || '')}', '${encodeURIComponent(entry.email || '')}', '${encodeURIComponent(entry.name || '')}')">
                            Reply
                        </button>
                        <button class="btn btn-danger btn-small" onclick="deleteContactMessage('${encodeURIComponent(entry.messageId || '')}')">
                            Delete
                        </button>
                    </td>
                </tr>
            `;
            }).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">No contact messages found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading contact messages:', error);
        const tbody = document.getElementById('contactMessagesBody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">Failed to load contact messages</td></tr>';
        }
    }
}

function getContactMessageStatusMeta(entry) {
    const replied = Boolean(entry?.replied);
    const source = String(entry?.source || '').trim().toUpperCase();

    if (replied) {
        return { label: 'Replied', badgeClass: 'badge-success' };
    }
    if (source === 'INBOX' || source === 'SYSTEM') {
        return { label: 'Received', badgeClass: 'badge-info' };
    }
    return { label: 'Pending', badgeClass: 'badge-warning' };
}

function formatContactSender(entry) {
    const name = String(entry?.name || '').trim();
    const email = String(entry?.email || '').trim();
    return name || email || '-';
}

function openContactMessageDetails(messageIdEncoded) {
    const messageId = decodeURIComponent(messageIdEncoded || '');
    if (!messageId) {
        showToast('Message ID missing', 'error');
        return;
    }

    const entry = contactMessagesCache.find((item) => String(item?.messageId || '') === messageId);
    if (!entry) {
        showToast('Message details not found', 'error');
        return;
    }

    const modal = document.getElementById('contactMessageModal');
    if (!modal) {
        showToast('Details modal not found', 'error');
        return;
    }

    const fromValue = formatContactSender(entry);

    document.getElementById('contactDetailSubject').textContent = entry.subject || 'No subject';
    document.getElementById('contactDetailFrom').textContent = fromValue;
    document.getElementById('contactDetailMessageId').textContent = entry.messageId || '-';
    document.getElementById('contactDetailSource').textContent = entry.source || '-';
    document.getElementById('contactDetailReceivedAt').textContent = entry.createdAt
        ? new Date(entry.createdAt).toLocaleString()
        : '-';
    document.getElementById('contactDetailBody').textContent = entry.message || '-';

    modal.classList.add('active');
}

function closeContactMessageModal() {
    document.getElementById('contactMessageModal')?.classList.remove('active');
}

async function loadFailedEmailNotifications() {
    try {
        const response = await api.get('/admin/email-notifications/failed');
        const tbody = document.getElementById('failedEmailNotificationsBody');
        if (!tbody) return;

        if (response.success && Array.isArray(response.data) && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            tbody.innerHTML = sorted.map((entry) => `
                <tr>
                    <td>${escapeHtml(entry.notificationId || '-')}</td>
                    <td>${escapeHtml(entry.channel || '-')}</td>
                    <td>${escapeHtml(entry.toEmail || '-')}</td>
                    <td>${escapeHtml(trimText(entry.subject || '-', 70))}</td>
                    <td><span class="badge ${entry.status === 'SENT' ? 'badge-success' : (entry.status === 'FAILED' ? 'badge-danger' : 'badge-warning')}">${escapeHtml(entry.status || 'PENDING')}</span></td>
                    <td>${entry.retryCount ?? 0}</td>
                    <td>${escapeHtml(trimText(entry.lastError || '-', 80))}</td>
                    <td>${entry.createdAt ? new Date(entry.createdAt).toLocaleString() : '-'}</td>
                    <td>
                        <button class="btn btn-small" onclick="resendFailedEmailNotification('${encodeURIComponent(entry.notificationId || '')}')">
                            Resend
                        </button>
                        <button class="btn btn-danger btn-small" onclick="deleteFailedEmailNotification('${encodeURIComponent(entry.notificationId || '')}')">
                            Delete
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="9" class="text-center">No failed email notifications</td></tr>';
        }
    } catch (error) {
        const tbody = document.getElementById('failedEmailNotificationsBody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="9" class="text-center">Failed to load notifications</td></tr>';
        }
    }
}

async function resendFailedEmailNotification(notificationIdEncoded) {
    const notificationId = decodeURIComponent(notificationIdEncoded || '');
    if (!notificationId) {
        showToast('Notification ID missing', 'error');
        return;
    }

    try {
        const response = await api.post(`/admin/email-notifications/failed/${notificationId}/resend`);
        if (response.success) {
            showToast(response.message || 'Resend attempted', 'success');
            const status = String(response?.data?.status || '').toUpperCase();
            if (status === 'SENT') {
                await loadContactMessages();
            } else {
                await loadFailedEmailNotifications();
            }
        }
    } catch (error) {
        showToast(error.message || 'Failed to resend notification', 'error');
    }
}

async function deleteFailedEmailNotification(notificationIdEncoded) {
    const notificationId = decodeURIComponent(notificationIdEncoded || '');
    if (!notificationId) {
        showToast('Notification ID missing', 'error');
        return;
    }

    const confirmed = window.confirm('Delete this failed email notification?');
    if (!confirmed) {
        return;
    }

    try {
        const response = await api.delete(`/admin/email-notifications/failed/${notificationId}`);
        if (response.success) {
            showToast('Failed email notification deleted', 'success');
            await loadFailedEmailNotifications();
        }
    } catch (error) {
        showToast(error.message || 'Failed to delete notification', 'error');
    }
}

async function resendPendingFailedEmailNotifications() {
    try {
        const response = await api.post('/admin/email-notifications/failed/resend-pending');
        if (response.success) {
            const sent = response.data?.sent ?? 0;
            showToast(`Resend attempted. Sent: ${sent}`, 'success');
            await loadFailedEmailNotifications();
        }
    } catch (error) {
        showToast(error.message || 'Failed to resend pending notifications', 'error');
    }
}

async function replyToContactMessage(messageIdEncoded, emailEncoded, nameEncoded) {
    const messageId = decodeURIComponent(messageIdEncoded || '');
    const recipientEmail = decodeURIComponent(emailEncoded || '');
    const recipientName = decodeURIComponent(nameEncoded || '');
    if (!messageId) {
        showToast('Message ID missing', 'error');
        return;
    }

    const subject = window.prompt(`Reply subject for ${recipientName || recipientEmail}:`, 'Re: Your PortLink inquiry');
    if (subject === null) return;
    if (!subject.trim()) {
        showToast('Reply subject is required', 'error');
        return;
    }

    const message = window.prompt('Reply message:');
    if (message === null) return;
    if (!message.trim()) {
        showToast('Reply message is required', 'error');
        return;
    }

    try {
        const response = await api.post(`/admin/contact-messages/${messageId}/reply`, {
            subject: subject.trim(),
            message: message.trim()
        });
        if (response.success) {
            const serverMessage = response.message || 'Reply processed';
            const wasQueued = serverMessage.toLowerCase().includes('queued');
            showToast(serverMessage, wasQueued ? 'warning' : 'success');
            loadContactMessages();
        }
    } catch (error) {
        showToast(error.message || 'Failed to send reply email', 'error');
    }
}

async function deleteContactMessage(messageIdEncoded) {
    const messageId = decodeURIComponent(messageIdEncoded || '');
    if (!messageId) {
        showToast('Message ID missing', 'error');
        return;
    }

    const confirmed = window.confirm('Delete this contact message from database?');
    if (!confirmed) {
        return;
    }

    try {
        const response = await api.delete(`/admin/contact-messages/${messageId}`);
        if (response.success) {
            showToast(response.message || 'Contact message deleted', 'success');
            loadContactMessages();
        }
    } catch (error) {
        showToast(error.message || 'Failed to delete contact message', 'error');
    }
}

function escapeHtml(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function trimText(value, maxLength) {
    const text = String(value || '').trim();
    if (text.length <= maxLength) {
        return text;
    }
    return `${text.substring(0, maxLength - 1)}...`;
}

function stripQuotedText(value) {
    const raw = String(value || '');
    const lines = raw.split(/\r?\n/);
    const kept = [];

    for (const line of lines) {
        const normalized = line.trim();
        const lower = normalized.toLowerCase();

        if (normalized.startsWith('>')) break;
        if (lower.startsWith('on ') && lower.includes(' wrote:')) break;
        if (lower.startsWith('from:')) break;
        if (lower.startsWith('sent:')) break;
        if (lower.startsWith('subject:')) break;
        if (lower.startsWith('to:')) break;
        if (lower.includes('original message')) break;
        if (lower.includes('forwarded message')) break;
        if (normalized.startsWith('-----')) break;

        kept.push(line);
    }

    const cleaned = kept.join('\n').replace(/\s+/g, ' ').trim();
    return cleaned || '(no message body)';
}

async function loadAssignedShipments() {
    try {
        const response = await api.get('/admin/shipments/assigned');
        const tbody = document.getElementById('assignedShipmentsBody');
        if (!tbody) return;

        if (response.success && Array.isArray(response.data) && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            tbody.innerHTML = sorted.map(row => `
                <tr>
                    <td>${row.driverName || '-'}</td>
                    <td>${row.phoneNumber || '-'}</td>
                    <td>${row.plateNumber || '-'}</td>
                    <td>${row.shipmentId || '-'}</td>
                    <td>${row.containerNumber || '-'}</td>
                    <td><span class="badge badge-${getStatusClass(getRecentShipmentStatus({ status: row.status, driverId: row.driverName }))}">${formatShipmentStatus(getRecentShipmentStatus({ status: row.status, driverId: row.driverName }))}</span></td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center">No assigned shipments found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading assigned shipments:', error);
    }
}

async function editDriver(driverId) {
    const adminPassword = window.prompt('Enter admin password to edit this driver:');
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        await api.post('/admin/verify-password', {
            password: adminPassword.trim()
        });
    } catch (error) {
        showToast('Wrong password', 'error');
        navigateToAdminSection('drivers');
        return;
    }

    try {
        const response = await api.get('/admin/drivers');
        if (!response.success || !Array.isArray(response.data)) {
            showToast('Unable to load driver details', 'error');
            return;
        }

        const driver = response.data.find(d => d.driverId === driverId);
        if (!driver) {
            showToast('Driver not found', 'error');
            return;
        }

        editingDriverId = driverId;
        editAdminPassword = adminPassword.trim();
        document.getElementById('driverUsername').value = driver.username || '';
        document.getElementById('driverName').value = driver.name || '';
        document.getElementById('driverPhone').value = driver.phoneNumber || '';
        document.getElementById('driverLicense').value = driver.licenseNumber || '';
        document.getElementById('driverEmail').value = driver.email || '';
        setEditDriverMode();
        navigateToAdminSection('add-driver');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function deleteDriver(driverId) {
    const confirmed = window.confirm('Are you sure you want to delete this driver?');
    if (!confirmed) {
        return;
    }

    const adminPassword = window.prompt('Enter admin password to confirm deletion:');
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.delete(`/admin/drivers/${driverId}`, {
            password: adminPassword
        });
        if (response.success) {
            showToast('Driver deleted successfully', 'success');
            loadDashboardStats();
            navigateToAdminSection('drivers');
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function toggleDriverStatus(driverId, currentStatus) {
    const nextStatus = currentStatus === 'OFF_DUTY' ? 'AVAILABLE' : 'OFF_DUTY';
    const actionLabel = nextStatus === 'AVAILABLE' ? 'activate' : 'deactivate';
    const adminPassword = window.prompt(`Enter admin password to ${actionLabel} this driver:`);
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.put(`/admin/drivers/${driverId}/status`, {
            adminPassword: adminPassword.trim(),
            status: nextStatus
        });
        if (response.success) {
            showToast(`Driver ${actionLabel}d successfully`, 'success');
            loadDrivers();
        }
    } catch (error) {
        showToast(error.message || 'Failed to update driver status', 'error');
    }
}

async function editCustomer(customerId) {
    const adminPassword = window.prompt('Enter admin password to edit this customer:');
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        await api.post('/admin/verify-password', {
            password: adminPassword.trim()
        });
    } catch (error) {
        showToast('Wrong password', 'error');
        navigateToAdminSection('customers');
        return;
    }

    try {
        const response = await api.get('/admin/customers');
        if (!response.success || !Array.isArray(response.data)) {
            showToast('Unable to load customer details', 'error');
            return;
        }

        const customer = response.data.find(c => c.userId === customerId);
        if (!customer) {
            showToast('Customer not found', 'error');
            return;
        }

        editingCustomerId = customerId;
        editCustomerAdminPassword = adminPassword.trim();
        document.getElementById('customerUsername').value = customer.username || '';
        document.getElementById('customerFullName').value = customer.fullName || '';
        document.getElementById('customerEmail').value = customer.email || '';
        document.getElementById('customerPhone').value = customer.phoneNumber || '';
        document.getElementById('customerActive').value = customer.active ? 'true' : 'false';
        navigateToAdminSection('edit-customer');
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function updateCustomer(event) {
    event.preventDefault();

    if (!editingCustomerId) {
        showToast('Customer context missing', 'error');
        navigateToAdminSection('customers');
        return;
    }

    const payload = {
        adminPassword: editCustomerAdminPassword,
        username: document.getElementById('customerUsername').value,
        fullName: document.getElementById('customerFullName').value,
        email: document.getElementById('customerEmail').value,
        phoneNumber: document.getElementById('customerPhone').value,
        active: document.getElementById('customerActive').value === 'true'
    };

    try {
        const response = await api.put(`/admin/customers/${editingCustomerId}`, payload);
        if (response.success) {
            showToast('Customer info was successfully updated', 'success');
            document.getElementById('editCustomerForm').reset();
            editingCustomerId = null;
            editCustomerAdminPassword = '';
            navigateToAdminSection('customers');
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function deleteCustomer(customerId) {
    const confirmed = window.confirm('Are you sure you want to delete this customer?');
    if (!confirmed) {
        return;
    }

    const adminPassword = window.prompt('Enter admin password to confirm deletion:');
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.delete(`/admin/customers/${customerId}`, {
            password: adminPassword.trim()
        });
        if (response.success) {
            showToast('Customer deleted successfully', 'success');
            navigateToAdminSection('customers');
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function toggleCustomerStatus(customerId, nextActive) {
    const actionLabel = nextActive ? 'activate' : 'deactivate';
    const adminPassword = window.prompt(`Enter admin password to ${actionLabel} this customer:`);
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.put(`/admin/customers/${customerId}`, {
            adminPassword: adminPassword.trim(),
            active: nextActive
        });
        if (response.success) {
            showToast(`Customer ${actionLabel}d successfully`, 'success');
            loadCustomers();
        }
    } catch (error) {
        showToast(error.message || 'Failed to update customer status', 'error');
    }
}

// Add truck
async function addTruck(event) {
    event.preventDefault();
    
    const truckData = {
        plateNumber: document.getElementById('truckPlate').value,
        capacity: document.getElementById('truckCapacity').value,
        ownerCompany: document.getElementById('truckOwner').value
    };
    
    try {
        const response = editingTruckId
            ? await api.put(`/admin/trucks/${editingTruckId}`, {
                ...truckData,
                adminPassword: editTruckAdminPassword
            })
            : await api.post('/admin/trucks', truckData);
        if (response.success) {
            showToast(editingTruckId ? 'Truck data updated successfully' : 'Truck added successfully', 'success');
            document.getElementById('addTruckForm').reset();
            setAddTruckMode();
            closeModal('truckModal');
            navigateToAdminSection('trucks');
            loadTrucks();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function editTruck(truckId) {
    const adminPassword = window.prompt('Enter admin password to edit truck info:');
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        await api.post('/admin/verify-password', { password: adminPassword.trim() });
        const response = await api.get('/admin/trucks');
        if (!response.success || !Array.isArray(response.data)) {
            throw new Error('Unable to load truck details');
        }

        const truck = response.data.find(item => item.truckId === truckId);
        if (!truck) {
            showToast('Truck not found', 'error');
            return;
        }

        editingTruckId = truckId;
        editTruckAdminPassword = adminPassword.trim();
        setEditTruckMode();

        document.getElementById('truckPlate').value = truck.plateNumber || '';
        document.getElementById('truckCapacity').value = truck.capacity || '';
        document.getElementById('truckOwner').value = truck.ownerCompany || '';
        document.getElementById('truckModal').classList.add('active');
    } catch (error) {
        showToast(error.message, 'error');
        navigateToAdminSection('trucks');
    }
}

async function deleteTruck(truckId) {
    const confirmed = window.confirm('Are you sure you want to delete this truck?');
    if (!confirmed) {
        return;
    }

    const adminPassword = window.prompt('Enter admin password to confirm deletion:');
    if (adminPassword === null) {
        return;
    }
    if (!adminPassword.trim()) {
        showToast('Admin password is required', 'error');
        return;
    }

    try {
        const response = await api.delete(`/admin/trucks/${truckId}`, {
            password: adminPassword.trim()
        });
        if (response.success) {
            showToast('Truck deleted successfully', 'success');
            navigateToAdminSection('trucks');
            loadTrucks();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

// Assign driver
async function assignDriver(event) {
    if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
    }
    
    const assignment = {
        shipmentId: document.getElementById('shipmentSelect').value,
        driverId: document.getElementById('driverSelect').value,
        truckId: document.getElementById('truckSelect').value
    };
    
    try {
        const response = await api.post('/admin/shipments/assign', assignment);
        if (response.success) {
            showToast('Driver assigned successfully', 'success', { refresh: true });
            loadAssignmentData();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }

    return false;
}

// Generate unlock code
async function generateUnlockCode(event) {
    event.preventDefault();
    
    const shipmentId = document.getElementById('codeShipmentSelect').value;
    
    try {
        const response = await api.post(`/admin/shipments/${shipmentId}/generate-code`);
        if (response.success) {
            showToast('Unlock code generated', 'success');
        }
    } catch (error) {
        if ((error.message || '').trim().toLowerCase() === 'unlock code exists') {
            showToast('Unlock code exists', 'error');
            return;
        }
        showToast(error.message, 'error');
    }
}

// Confirm payment
async function confirmPayment(shipmentId) {
    try {
        const response = await api.post(`/admin/shipments/${shipmentId}/confirm-payment`);
        if (response.success) {
            showToast('Payment confirmed', 'success');
            loadDashboardStats();
            const row = document.querySelector(`#paymentsBody tr[data-shipment-id="${shipmentId}"]`);
            if (row) {
                const badge = row.querySelector('.payment-status-badge');
                const actionCell = row.querySelector('.payment-action-cell');
                if (badge) {
                    badge.className = 'badge badge-success payment-status-badge';
                    badge.textContent = 'PAID';
                }
                if (actionCell) {
                    actionCell.innerHTML = '<span class="text-muted">Confirmed</span>';
                }
            } else {
                loadPendingPayments();
            }
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

// Generate report
async function generateReport(type) {
    try {
        const response = await api.get(`/admin/reports/${type}`);
        const reportContent = document.getElementById('reportContent');
        
        if (response.success) {
            // Format and display report
            currentReportData = response.data || {};
            reportContent.innerHTML = formatReport(currentReportData);
            await ensureReportShipments(currentReportData);
            renderReportShipmentsTable(currentReportData);
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

// Helper functions
function getStatusClass(status) {
    switch(status) {
        case 'PENDING': return 'warning';
        case 'ASSIGNED': return 'info';
        case 'IN_TRANSIT': return 'info';
        case 'DELIVERED': return 'success';
        default: return 'secondary';
    }
}

function getDriverStatusClass(status) {
    switch(status) {
        case 'AVAILABLE': return 'success';
        case 'ON_TRIP': return 'info';
        case 'OFF_DUTY': return 'warning';
        default: return 'secondary';
    }
}

function getTruckStatusClass(status) {
    switch(status) {
        case 'AVAILABLE': return 'success';
        case 'ASSIGNED': return 'info';
        case 'MAINTENANCE': return 'warning';
        default: return 'secondary';
    }
}

// Modal functions
function showAddDriverModal() {
    navigateToAdminSection('add-driver');
}

function formatShipmentStatus(status) {
    switch (status) {
        case 'ASSIGNED': return 'Assigned';
        case 'PENDING': return 'Pending';
        case 'IN_TRANSIT': return 'On Transit';
        case 'DELIVERED': return 'Delivered';
        default: return status || 'Pending';
    }
}

function getRecentShipmentStatus(shipment) {
    const rawStatus = String(shipment?.status || '').toUpperCase();
    const hasDriverAssigned = !!(shipment?.driverId && String(shipment.driverId).trim());

    if (rawStatus === 'DELIVERED') {
        return 'DELIVERED';
    }
    if (rawStatus === 'IN_TRANSIT') {
        return 'IN_TRANSIT';
    }
    if (hasDriverAssigned) {
        return 'ASSIGNED';
    }
    return 'PENDING';
}

function getAssignedStatusClass(status) {
    switch (status) {
        case 'PENDING': return 'warning';
        case 'IN_TRANSIT': return 'info';
        case 'DELIVERED': return 'success';
        default: return 'secondary';
    }
}

function formatAssignedStatus(status) {
    switch (status) {
        case 'PENDING': return 'Pending';
        case 'IN_TRANSIT': return 'On Transit';
        case 'DELIVERED': return 'Delivered';
        default: return status || 'Pending';
    }
}

function showAddTruckModal() {
    document.getElementById('addTruckForm').reset();
    setAddTruckMode();
    document.getElementById('truckModal').classList.add('active');
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.remove('active');
    if (modalId === 'truckModal') {
        document.getElementById('addTruckForm').reset();
        setAddTruckMode();
    }
}

// Copy code
function copyCode() {
    const code = document.getElementById('codeDisplay').textContent;
    navigator.clipboard.writeText(code);
    showToast('Code copied to clipboard', 'success');
}

// Logout
function logout() {
    api.logout();
    window.location.href = '/';
}

// Show toast
function showToast(message, type, options = {}) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.add('show');
    const refresh = options && options.refresh === true;
    const refreshDelayMs = Number.isFinite(options?.refreshDelayMs) ? options.refreshDelayMs : 500;
    
    setTimeout(() => {
        toast.classList.remove('show');
        if (refresh && !window.__portlinkInterfaceRefreshScheduled) {
            window.__portlinkInterfaceRefreshScheduled = true;
            setTimeout(() => window.location.reload(), refreshDelayMs);
        }
    }, 3000);
}

// Format report
function formatReport(data) {
    const reportType = data.reportType || 'Report';
    const from = data.from ? new Date(data.from).toLocaleString() : '-';
    const to = data.to ? new Date(data.to).toLocaleString() : '-';
    return `
        <h3>${reportType} Report Summary</h3>
        <p>Period: ${from} to ${to}</p>
        <p>Total Shipments: ${data.totalShipments || 0}</p>
        <p>Total Revenue: KES ${data.totalRevenue?.toLocaleString() || 0}</p>
        <p>Assigned: ${data.assigned || 0}</p>
        <p>Completed: ${data.completed || 0}</p>
        <p>In Transit: ${data.inTransit || 0}</p>
        <p>Pending: ${data.pending || 0}</p>
    `;
}

function getReportRange(data) {
    const from = data?.from ? new Date(data.from) : null;
    const to = data?.to ? new Date(data.to) : null;
    const fromValid = from && !Number.isNaN(from.getTime());
    const toValid = to && !Number.isNaN(to.getTime());
    return {
        from: fromValid ? from : null,
        to: toValid ? to : null
    };
}

function getShipmentDateForReport(shipment) {
    const candidates = [
        shipment?.deliveredAt,
        shipment?.actualArrival,
        shipment?.createdAt,
        shipment?.assignedAt,
        shipment?.updatedAt,
        shipment?.date,
        shipment?.timestamp
    ];
    for (const value of candidates) {
        if (!value) continue;
        const parsed = new Date(value);
        if (!Number.isNaN(parsed.getTime())) {
            return parsed;
        }
    }
    return null;
}

function filterShipmentsByReportRange(shipments, data) {
    const { from, to } = getReportRange(data);
    if (!from && !to) return shipments;
    return shipments.filter((shipment) => {
        const date = getShipmentDateForReport(shipment);
        if (!date) return false;
        if (from && date < from) return false;
        if (to && date > to) return false;
        return true;
    });
}

async function ensureReportShipments(data) {
    const existing = getReportShipments(data);
    if (Array.isArray(existing) && existing.length > 0) {
        return;
    }

    try {
        const fallbackResponse = await api.get('/admin/shipments/management');
        if (fallbackResponse.success && Array.isArray(fallbackResponse.data)) {
            data.shipments = fallbackResponse.data;
        }
    } catch (_) {
        // Ignore fallback errors; the UI will show empty state.
    }
}

function getReportShipments(data) {
    if (!data) return [];
    return (
        data.shipments ||
        data.shipmentDetails ||
        data.shipmentsDetails ||
        data.items ||
        []
    );
}

function formatReportDate(value) {
    if (!value) return '-';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleString();
}

function resolveReportPayment(shipment) {
    if (!shipment) return '-';
    if (shipment.payment) return shipment.payment;
    if (shipment.paymentStatus) return shipment.paymentStatus;
    if (typeof shipment.paymentConfirmed === 'boolean') {
        return shipment.paymentConfirmed ? 'Paid' : 'Pending';
    }
    return '-';
}

function resolveReportAmount(shipment) {
    const amount = shipment?.amountPaid ?? shipment?.cost ?? shipment?.amount ?? null;
    if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
        return '-';
    }
    return `KES ${Number(amount).toLocaleString()}`;
}

function resolveReportStatus(shipment) {
    const status = String(shipment?.status || shipment?.shipmentStatus || '').toUpperCase();
    if (!status) return '-';
    return formatShipmentStatus(status);
}

function normalizeReportCell(value, fallback = '-') {
    const text = String(value ?? '').trim();
    return text ? text : fallback;
}

function renderReportShipmentsTable(data) {
    const tbody = document.getElementById('reportShipmentsBody');
    if (!tbody) return;
    const shipments = filterShipmentsByReportRange(getReportShipments(data), data);

    if (!Array.isArray(shipments) || shipments.length === 0) {
        tbody.innerHTML = '<tr><td colspan="13" class="text-center">No shipments found for this report.</td></tr>';
        return;
    }

    tbody.innerHTML = shipments.map((shipment) => `
        <tr>
            <td>${normalizeReportCell(shipment.shipmentId)}</td>
            <td>${normalizeReportCell(shipment.customerName || shipment.customer || shipment.customerFullName)}</td>
            <td>${normalizeReportCell(shipment.customerPhoneNumber || shipment.customerPhone || shipment.phoneNumber)}</td>
            <td>${normalizeReportCell(shipment.containerNumber || shipment.containerNo)}</td>
            <td>${normalizeReportCell(shipment.originPort || shipment.origin)}</td>
            <td>${normalizeReportCell(shipment.destinationPort || shipment.destination)}</td>
            <td>${normalizeReportCell(resolveReportStatus(shipment))}</td>
            <td>${normalizeReportCell(resolveReportPayment(shipment))}</td>
            <td>${normalizeReportCell(shipment.driverName || shipment.driver)}</td>
            <td>${normalizeReportCell(shipment.truckPlateNumber || shipment.plateNumber || shipment.truckPlate)}</td>
            <td>${normalizeReportCell(resolveReportAmount(shipment))}</td>
            <td>${normalizeReportCell(formatReportDate(shipment.deliveredAt || shipment.actualArrival))}</td>
            <td>${normalizeReportCell(formatReportDate(shipment.createdAt || shipment.assignedAt || shipment.updatedAt || shipment.date))}</td>
        </tr>
    `).join('');
}

function buildReportReceiptDocument(data) {
    const safe = (value) => String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const reportType = data?.reportType || 'Report';
    const from = data?.from ? new Date(data.from).toLocaleString() : '-';
    const to = data?.to ? new Date(data.to).toLocaleString() : '-';
    const shipments = getReportShipments(data);

    const rows = (Array.isArray(shipments) && shipments.length > 0)
        ? shipments.map((shipment) => `
            <tr>
                <td>${safe(normalizeReportCell(shipment.shipmentId))}</td>
                <td>${safe(normalizeReportCell(shipment.customerName || shipment.customer || shipment.customerFullName))}</td>
                <td>${safe(normalizeReportCell(shipment.customerPhoneNumber || shipment.customerPhone || shipment.phoneNumber))}</td>
                <td>${safe(normalizeReportCell(shipment.containerNumber || shipment.containerNo))}</td>
                <td>${safe(normalizeReportCell(shipment.originPort || shipment.origin))}</td>
                <td>${safe(normalizeReportCell(shipment.destinationPort || shipment.destination))}</td>
                <td>${safe(normalizeReportCell(resolveReportStatus(shipment)))}</td>
                <td>${safe(normalizeReportCell(resolveReportPayment(shipment)))}</td>
                <td>${safe(normalizeReportCell(shipment.driverName || shipment.driver))}</td>
                <td>${safe(normalizeReportCell(shipment.truckPlateNumber || shipment.plateNumber || shipment.truckPlate))}</td>
                <td>${safe(normalizeReportCell(resolveReportAmount(shipment)))}</td>
                <td>${safe(normalizeReportCell(formatReportDate(shipment.deliveredAt || shipment.actualArrival)))}</td>
                <td>${safe(normalizeReportCell(formatReportDate(shipment.createdAt || shipment.assignedAt || shipment.updatedAt || shipment.date)))}</td>
            </tr>
        `).join('')
        : `<tr><td colspan="13">No shipments found for this report.</td></tr>`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safe(reportType)} Receipt</title>
  <style>
    body { font-family: Calibri, "Segoe UI", Arial, sans-serif; margin: 24px; color: #111827; }
    .receipt { border: 1px solid #e5e7eb; padding: 24px; border-radius: 12px; max-width: 1100px; margin: 0 auto; }
    .header { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; margin-bottom: 16px; text-align: left; background: #0f2453; color: #f9fafb; padding: 16px; border-radius: 12px; }
    .brand { max-width: 360px; }
    .brand-name { font-size: 20px; font-weight: 700; color: #f9fafb; }
    .brand-subtitle { font-size: 12px; color: #e5e7eb; margin-top: 4px; }
    .label { text-transform: uppercase; letter-spacing: 0.08em; font-size: 12px; color: #e5e7eb; margin: 0; }
    .meta { font-size: 13px; color: #e5e7eb; }
    .summary { margin-top: 16px; }
    .summary-grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px 16px; }
    .summary-grid li span { display: block; font-size: 11px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.06em; }
    .summary-grid li strong { font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12.5px; }
    th, td { border: 1px solid #e5e7eb; padding: 8px; text-align: left; vertical-align: top; }
    th { background: #f3f4f6; font-weight: 700; }
    .footer { margin-top: 24px; font-size: 12px; color: #6b7280; text-align: center; border-top: 1px solid #e5e7eb; padding-top: 16px; }
    .footer-top { display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .footer-bottom { margin-top: 10px; font-size: 12px; color: #6b7280; }
    @media print { body { margin: 0; } .receipt { border: none; box-shadow: none; } }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="header">
      <div class="brand">
        <div class="brand-name">PortLink</div>
        <div class="brand-subtitle">Port Management System</div>
      </div>
      <p class="label">${safe(reportType)} Receipt</p>
      <div class="meta">Period: ${safe(from)} to ${safe(to)}</div>
      <div class="meta">Total Shipments: ${safe(data?.totalShipments ?? (Array.isArray(shipments) ? shipments.length : 0))}</div>
    </div>
    <div class="summary">
      <ul class="summary-grid">
        <li><span>Total Revenue</span><strong>KES ${safe(Number(data?.totalRevenue ?? 0).toLocaleString())}</strong></li>
        <li><span>Assigned</span><strong>${safe(data?.assigned ?? 0)}</strong></li>
        <li><span>Completed</span><strong>${safe(data?.completed ?? 0)}</strong></li>
        <li><span>In Transit</span><strong>${safe(data?.inTransit ?? 0)}</strong></li>
        <li><span>Pending</span><strong>${safe(data?.pending ?? 0)}</strong></li>
        <li><span>Payments</span><strong>${safe(data?.paymentCount ?? 0)}</strong></li>
      </ul>
    </div>
    <h3 style="margin: 16px 0 0;">Shipment Details</h3>
    <table>
      <thead>
        <tr>
          <th>Shipment ID</th>
          <th>Customer</th>
          <th>Phone</th>
          <th>Container No</th>
          <th>Origin</th>
          <th>Destination</th>
          <th>Status</th>
          <th>Payment</th>
          <th>Driver</th>
          <th>Truck</th>
          <th>Amount</th>
          <th>Delivered At</th>
          <th>Date</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
    <div class="footer">
      <div class="footer-top">
        <div class="brand-name">Port<span>Link</span></div>
      </div>
      <div class="footer-bottom">&copy; 2026 PortLink System. All rights reserved. | Boniface Muinde</div>
    </div>
  </div>
</body>
</html>`;
}

function printReportReceipt() {
    const data = currentReportData || {};
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
        showToast('Popup blocked. Allow popups to print.', 'warning');
        return;
    }
    const html = buildReportReceiptDocument(data);
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.onload = () => {
        printWindow.print();
    };
}
