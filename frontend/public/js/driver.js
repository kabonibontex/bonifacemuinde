let driverPageInitialized = false;
const DRIVER_SECTIONS = ['dashboard', 'statistics', 'shipments', 'checkout', 'updates', 'gps', 'unlock', 'payments', 'receipt'];
let activeShipmentsForUpdate = [];
let gpsShipments = [];
let autoLocationIntervalId = null;
let currentActiveShipmentId = null;
let unlockCodeHideTimeoutId = null;
let pendingGpsEtaShipmentId = null;
let pendingGpsEtaBaseTime = null;
let driverReceiptShipmentsCache = [];
let driverReceiptData = null;
let driverProfileCache = null;
const driverCharts = {
    bar: null,
    line: null,
    pie: null
};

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

function responseSucceeded(response) {
    if (response && typeof response === 'object' && Object.prototype.hasOwnProperty.call(response, 'success')) {
        return Boolean(response.success);
    }
    return true;
}

function responsePayload(response) {
    if (response && typeof response === 'object' && Object.prototype.hasOwnProperty.call(response, 'success')) {
        return response.data;
    }
    return response;
}

function toDateTimeLocalValue(dateLike) {
    if (!dateLike) return '';
    const date = new Date(dateLike);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function formatEtaForDisplay(value) {
    if (!value) {
        return 'Not set';
    }
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleString();
    }
    return String(value);
}

function getDriverSectionFromPath() {
    const params = new URLSearchParams(window.location.search);
    const querySection = (params.get('section') || '').toLowerCase();
    if (DRIVER_SECTIONS.includes(querySection)) return querySection;

    const hashSection = (window.location.hash || '').replace('#', '').toLowerCase();
    if (DRIVER_SECTIONS.includes(hashSection)) return hashSection;

    return 'dashboard';
}

function setDriverSectionInUrl(section) {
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

function navigateToDriverSection(section) {
    const safeSection = DRIVER_SECTIONS.includes(section) ? section : 'dashboard';
    setDriverSectionInUrl(safeSection);
    showSection(safeSection);
    loadSectionData(safeSection);
    window.location.hash = safeSection;
    return false;
}

// Check authentication
function initializeDriverPage() {
    if (driverPageInitialized) {
        return;
    }
    driverPageInitialized = true;

    if (!api.isAuthenticated() || api.getCurrentUser()?.role !== 'DRIVER') {
        window.location.href = '/login';
        return;
    }

    setupMobileSidebar();

    // Load driver data
    loadDriverData();
    setupProfileModal();
    setupDriverReceiptSection();
    const currentSection = getDriverSectionFromPath();
    showSection(currentSection);
    loadSectionData(currentSection);
    startDriverAutoLocationUpdates();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeDriverPage);
} else {
    initializeDriverPage();
}

// Load driver info
function loadDriverData() {
    const user = api.getCurrentUser();
    if (user) {
        document.getElementById('driverName').textContent = user.fullName;
        document.getElementById('welcomeDriver').textContent = user.fullName;
        applyAvatarToElement(document.getElementById('driverAvatar'), user.avatarBase64, user.fullName);
    }
}

let profileAvatarBase64 = '';

function setupProfileModal(retryCount = 0) {
    const avatar = document.getElementById('driverAvatar');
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

    const avatarSelector = '#driverAvatar, .user-avatar.is-clickable';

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
    return nameInput && nameInput.value ? nameInput.value : api.getCurrentUser()?.fullName || 'D';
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
        applyAvatarToElement(document.getElementById('profileAvatarPreview'), profileAvatarBase64, user.fullName || 'D');
    } catch (error) {
        showToast(error.message || 'Failed to load profile', 'error');
    }
}

async function saveProfile(event) {
    event.preventDefault();
    const payload = {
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
                fullName: resolvedProfile.fullName,
                email: resolvedProfile.email ?? payload.email,
                phoneNumber: resolvedProfile.phoneNumber ?? payload.phoneNumber,
                avatarBase64: resolvedProfile.avatarBase64 ?? payload.avatarBase64
            });
            if (updated) {
                const displayName = updated.fullName || 'Driver';
                document.getElementById('driverName').textContent = displayName;
                document.getElementById('welcomeDriver').textContent = displayName;
                applyAvatarToElement(document.getElementById('driverAvatar'), updated.avatarBase64, displayName);
            }
            applyAvatarToElement(
                document.getElementById('profileAvatarPreview'),
                resolvedProfile.avatarBase64 ?? payload.avatarBase64,
                resolvedProfile.fullName
            );
            driverProfileCache = null;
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

window.loadDriverReceiptDetails = loadDriverReceiptDetails;
window.printDriverReceipt = printDriverReceipt;
window.downloadDriverReceipt = downloadDriverReceipt;

// Show different sections
function showSection(section) {
    const safeSection = DRIVER_SECTIONS.includes(section) ? section : 'dashboard';

    // Update active menu
    document.querySelectorAll('.sidebar-menu a').forEach(link => {
        link.classList.remove('active');
    });
    const activeLink = document.querySelector(`.sidebar-menu a[data-section="${safeSection}"]`);
    if (activeLink) {
        activeLink.classList.add('active');
    }
    
    // Hide all sections
    document.querySelectorAll('.dashboard-section').forEach(s => {
        s.classList.remove('active');
    });
    
    // Show selected section
    const sectionEl = document.getElementById(`${safeSection}-section`);
    if (sectionEl) {
        sectionEl.classList.add('active');
    }
}

function loadSectionData(section) {
    switch(section) {
        case 'dashboard':
            loadDashboardStats();
            loadRecentShipments();
            break;
        case 'statistics':
            loadDriverStatistics();
            break;
        case 'shipments':
            loadAllShipments();
            break;
        case 'checkout':
            loadCheckoutShipments();
            break;
        case 'updates':
            loadStatusShipments();
            break;
        case 'gps':
            loadGpsRoutes();
            break;
        case 'unlock':
            loadUnlockShipments();
            break;
        case 'payments':
            loadPaymentHistory();
            break;
        case 'receipt':
            loadDriverReceiptShipments();
            break;
    }
}

function setupDriverReceiptSection(retryCount = 0) {
    const select = document.getElementById('driverReceiptShipmentSelect');
    if (!select) {
        if (retryCount < 5) {
            setTimeout(() => setupDriverReceiptSection(retryCount + 1), 200);
        }
        return;
    }

    if (select.dataset.receiptReady === 'true') {
        return;
    }
    select.dataset.receiptReady = 'true';

    select.addEventListener('change', () => {
        if (select.value) {
            loadDriverReceiptDetails();
        } else {
            resetDriverReceiptPreview();
        }
    });
}

async function loadDriverReceiptShipments() {
    const select = document.getElementById('driverReceiptShipmentSelect');
    if (!select) return;
    const user = api.getCurrentUser();
    if (!user) return;

    try {
        const response = await api.get(`/driver/shipments?driverId=${user.userId}`);
        const shipments = responsePayload(response) || [];
        driverReceiptShipmentsCache = shipments;

        if (!Array.isArray(shipments) || shipments.length === 0) {
            select.innerHTML = '<option value="">No shipments available</option>';
            resetDriverReceiptPreview('No shipments found for your account.');
            return;
        }

        const currentValue = select.value;
        const sorted = sortByLatest(shipments);

        select.innerHTML = '<option value="">Select a shipment</option>' + sorted.map((shipment) => `
            <option value="${shipment.shipmentId}">
                ${shipment.shipmentId} - ${shipment.originPort} to ${shipment.destinationPort}
            </option>
        `).join('');

        if (currentValue) {
            select.value = currentValue;
        }
    } catch (error) {
        select.innerHTML = '<option value="">Failed to load shipments</option>';
        resetDriverReceiptPreview('Unable to load shipments for receipts.');
    }
}

function resetDriverReceiptPreview(message = 'Select a shipment to view its receipt.') {
    driverReceiptData = null;
    updateDriverReceiptStatus(message, false);
    updateDriverReceiptFields({
        shipmentId: '-',
        driverName: '-',
        driverPhone: '-',
        licenseNumber: '-',
        truckPlate: '-',
        ownerCompany: '-',
        customerName: '-',
        customerPhone: '-',
        paymentId: '-',
        timePaid: '-',
        originPort: '-',
        destinationPort: '-'
    });
    updateDriverReceiptActions(false);
}

function updateDriverReceiptFields(data) {
    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) {
            el.textContent = value;
        }
    };

    setText('driverReceiptShipmentId', data.shipmentId);
    setText('driverReceiptDriverName', data.driverName);
    setText('driverReceiptDriverPhone', data.driverPhone);
    setText('driverReceiptLicense', data.licenseNumber);
    setText('driverReceiptTruckPlate', data.truckPlate);
    setText('driverReceiptOwnerCompany', data.ownerCompany);
    setText('driverReceiptCustomerName', data.customerName);
    setText('driverReceiptCustomerPhone', data.customerPhone);
    setText('driverReceiptPaymentId', data.paymentId);
    setText('driverReceiptTimePaid', data.timePaid);
    setText('driverReceiptOriginPort', data.originPort);
    setText('driverReceiptDestinationPort', data.destinationPort);
}

function updateDriverReceiptStatus(message, ready) {
    const status = document.getElementById('driverReceiptStatus');
    const badge = document.getElementById('driverReceiptBadge');
    if (status) {
        status.textContent = message;
    }
    if (badge) {
        badge.textContent = ready ? 'Ready' : 'Pending';
        badge.classList.toggle('is-ready', !!ready);
    }
}

function updateDriverReceiptActions(isReady) {
    const printBtn = document.getElementById('driverReceiptPrintBtn');
    const downloadBtn = document.getElementById('driverReceiptDownloadBtn');
    if (printBtn) printBtn.disabled = !isReady;
    if (downloadBtn) downloadBtn.disabled = !isReady;
}

function formatReceiptDateTime(rawDate) {
    if (!rawDate) return '-';
    const date = new Date(rawDate);
    if (Number.isNaN(date.getTime())) return '-';

    const pad = (value) => String(value).padStart(2, '0');
    const yyyy = date.getFullYear();
    const mm = pad(date.getMonth() + 1);
    const dd = pad(date.getDate());
    const hh = pad(date.getHours());
    const min = pad(date.getMinutes());
    const sec = pad(date.getSeconds());
    return `${yyyy}-${mm}-${dd}, T ${hh}:${min}:${sec}`;
}

function normalizePaymentStatus(rawStatus) {
    const value = String(rawStatus || '').toUpperCase();
    if (value === 'COMPLETED' || value === 'PAID') return 'PAID';
    if (value === 'FAILED') return 'FAILED';
    return 'PENDING';
}

function resolvePaymentId(payment) {
    return payment?.paymentId || payment?.mpesaReceiptNumber || payment?.checkoutRequestId || payment?.id || '-';
}

async function getDriverProfile() {
    if (driverProfileCache) {
        return driverProfileCache;
    }
    try {
        const response = await profileService.getProfile();
        const data = response && response.success ? response.data : null;
        driverProfileCache = data || api.getCurrentUser() || {};
        return driverProfileCache;
    } catch (error) {
        driverProfileCache = api.getCurrentUser() || {};
        return driverProfileCache;
    }
}

async function loadDriverReceiptDetails() {
    const select = document.getElementById('driverReceiptShipmentSelect');
    if (!select) return;
    const shipmentId = select.value;
    if (!shipmentId) {
        resetDriverReceiptPreview();
        return;
    }

    try {
        const shipmentResponse = await api.get(`/shipments/${shipmentId}`);
        const shipment = responsePayload(shipmentResponse);
        if (!shipment) {
            resetDriverReceiptPreview('Shipment not found. Please select another shipment.');
            return;
        }

        let payment = null;
        try {
            const paymentResponse = await api.get(`/payments/shipment/${shipmentId}`);
            if (paymentResponse?.success && paymentResponse.data) {
                payment = paymentResponse.data;
            }
        } catch (_) {
            payment = null;
        }

        const profile = await getDriverProfile();
        const paymentStatus = normalizePaymentStatus(payment?.status);
        const paymentReady = shipment.paymentConfirmed || paymentStatus === 'PAID';
        const receiptData = {
            shipmentId: shipment.shipmentId || '-',
            driverName: profile.fullName || shipment.driverName || 'Driver',
            driverPhone: profile.phoneNumber || shipment.driverPhoneNumber || '-',
            licenseNumber: profile.licenseNumber || shipment.driverLicenseNumber || '-',
            truckPlate: shipment.truckPlateNumber || '-',
            ownerCompany: shipment.truckOwnerCompany || '-',
            customerName: shipment.customerName || '-',
            customerPhone: shipment.customerPhoneNumber || '-',
            paymentId: resolvePaymentId(payment),
            timePaid: formatReceiptDateTime(payment?.paymentDate),
            originPort: shipment.originPort || '-',
            destinationPort: shipment.destinationPort || '-',
            ready: paymentReady
        };

        driverReceiptData = receiptData;
        updateDriverReceiptFields(receiptData);
        updateDriverReceiptActions(receiptData.ready);

        if (receiptData.ready) {
            updateDriverReceiptStatus('Receipt ready for print or download.', true);
        } else {
            updateDriverReceiptStatus('Receipt will be available once payment is confirmed.', false);
        }
    } catch (error) {
        resetDriverReceiptPreview('Failed to load receipt details.');
    }
}

function escapeReceiptHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function buildDriverReceiptDocument(data) {
    const safe = (value) => escapeReceiptHtml(value);
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Receipt ${safe(data.shipmentId)}</title>
  <style>
    body { font-family: "Courier New", Courier, monospace; margin: 24px; color: #111827; }
    .receipt { border: 1px solid #e5e7eb; padding: 24px; border-radius: 12px; max-width: 800px; margin: 0 auto; }
    .header { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; margin-bottom: 16px; text-align: center; background: #0f2453; color: #f9fafb; padding: 16px; border-radius: 12px; }
    .brand { max-width: 360px; }
    .brand-name { font-size: 20px; font-weight: 700; color: #f9fafb; }
    .brand-subtitle { font-size: 12px; color: #e5e7eb; margin-top: 4px; }
    .label { text-transform: uppercase; letter-spacing: 0.08em; font-size: 12px; color: #6b7280; margin: 0 0 6px; }
    .badge { padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #10b981; color: white; }
    .list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px 20px; }
    .list li span { display: block; font-size: 12px; color: #6b7280; margin-bottom: 4px; }
    .list li strong { font-size: 15px; }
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
      <p class="label">Shipment Receipt</p>
      <h2>${safe(data.shipmentId)}</h2>
      <div class="badge">Payment Confirmed</div>
    </div>
    <ul class="list">
      <li><span>Driver Name</span><strong>${safe(data.driverName)}</strong></li>
      <li><span>Driver Phone No</span><strong>${safe(data.driverPhone)}</strong></li>
      <li><span>Driver Licence No</span><strong>${safe(data.licenseNumber)}</strong></li>
      <li><span>Truck Plate No</span><strong>${safe(data.truckPlate)}</strong></li>
      <li><span>Owner Company</span><strong>${safe(data.ownerCompany)}</strong></li>
      <li><span>Customer Name</span><strong>${safe(data.customerName)}</strong></li>
      <li><span>Customer Phone No</span><strong>${safe(data.customerPhone)}</strong></li>
      <li><span>Payment ID</span><strong>${safe(data.paymentId)}</strong></li>
      <li><span>Time Paid</span><strong>${safe(data.timePaid)}</strong></li>
      <li><span>Origin Port</span><strong>${safe(data.originPort)}</strong></li>
      <li><span>Destination Port</span><strong>${safe(data.destinationPort)}</strong></li>
    </ul>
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

function printDriverReceipt() {
    if (!driverReceiptData?.ready) {
        showToast('Receipt is not available yet.', 'warning');
        return;
    }

    const html = buildDriverReceiptDocument(driverReceiptData);
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
        showToast('Popup blocked. Allow popups to print.', 'warning');
        return;
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.onload = () => {
        printWindow.print();
    };
}

function loadJsPdf() {
    if (window.jspdf?.jsPDF) {
        return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load PDF library'));
        document.head.appendChild(script);
    });
}

async function generateDriverReceiptPdf(data) {
    await loadJsPdf();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });

    doc.setFont('courier', 'normal');
    doc.setFontSize(12);

    const marginX = 48;
    let currentY = 60;
    const lineGap = 18;

    doc.setFontSize(18);
    doc.text('PortLink', marginX, currentY);
    currentY += 16;
    doc.setFontSize(10);
    doc.text('Port Management System', marginX, currentY);
    currentY += lineGap;
    doc.setFontSize(16);
    doc.text(`Receipt: ${data.shipmentId}`, marginX, currentY);
    currentY += lineGap + 8;

    doc.setFontSize(12);
    const lines = [
        ['Driver Name', data.driverName],
        ['Driver Phone No', data.driverPhone],
        ['Driver Licence No', data.licenseNumber],
        ['Truck Plate No', data.truckPlate],
        ['Owner Company', data.ownerCompany],
        ['Customer Name', data.customerName],
        ['Customer Phone No', data.customerPhone],
        ['Payment ID', data.paymentId],
        ['Time Paid', data.timePaid],
        ['Origin Port', data.originPort],
        ['Destination Port', data.destinationPort]
    ];

    const maxWidth = 520;
    lines.forEach(([label, value]) => {
        const labelText = `${label}:`;
        const valueText = value || '-';
        doc.text(labelText, marginX, currentY);
        currentY += lineGap;
        const wrapped = doc.splitTextToSize(String(valueText), maxWidth);
        wrapped.forEach((line) => {
            doc.text(line, marginX + 14, currentY);
            currentY += lineGap;
        });
        currentY += 4;
        if (currentY > 760) {
            doc.addPage();
            currentY = 60;
        }
    });

    doc.setFontSize(9);
    doc.text('© 2026 PortLink System. All rights reserved. | Boniface Muinde', marginX, 820);
    doc.save(`receipt_${data.shipmentId || 'shipment'}.pdf`);
}

function downloadDriverReceipt() {
    if (!driverReceiptData?.ready) {
        showToast('Receipt is not available yet.', 'warning');
        return;
    }

    generateDriverReceiptPdf(driverReceiptData).catch((error) => {
        console.error('Failed to generate receipt PDF', error);
        showToast('Failed to download PDF receipt.', 'error');
    });
}

async function getDriverStatsData() {
    const user = api.getCurrentUser();
    const [shipmentsResponse, earningsResponse] = await Promise.all([
        api.get(`/driver/shipments?driverId=${user.userId}`),
        api.get(`/driver/earnings?driverId=${user.userId}`)
    ]);
    const shipments = responsePayload(shipmentsResponse) || [];
    const earnings = responsePayload(earningsResponse) || {};
    const currentShipments = shipments.filter(s => s.status !== 'DELIVERED' && s.status !== 'CANCELLED');

    return {
        shipments,
        currentShipments,
        totalShipments: shipments.length,
        currentShipment: currentShipments.length,
        completed: shipments.filter(s => s.status === 'DELIVERED').length,
        totalEarned: Number(earnings.totalEarned) || 0,
        shipmentsResponse
    };
}

async function loadChartLibrary() {
    if (window.Chart) {
        return;
    }

    await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/chart.js';
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

function destroyStatisticsCharts() {
    Object.keys(driverCharts).forEach((key) => {
        if (driverCharts[key]) {
            driverCharts[key].destroy();
            driverCharts[key] = null;
        }
    });
}

function renderDriverStatisticsCharts(stats) {
    const metrics = [
        { label: 'Total Shipment', value: Number(stats.totalShipments) || 0 },
        { label: 'Current Shipment', value: Number(stats.currentShipment) || 0 },
        { label: 'Completed', value: Number(stats.completed) || 0 }
    ];
    const labels = metrics.map((metric) => metric.label);
    const values = metrics.map((metric) => metric.value);
    const barCtx = document.getElementById('driverStatsBarChart');
    const lineCtx = document.getElementById('driverStatsLineChart');
    const pieCtx = document.getElementById('driverStatsPieChart');

    if (!barCtx || !lineCtx || !pieCtx || !window.Chart) {
        return;
    }

    destroyStatisticsCharts();

    driverCharts.bar = new Chart(barCtx, {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: 'Driver Metrics',
                data: values,
                backgroundColor: ['#1f77b4', '#ff7f0e', '#2ca02c', '#17becf']
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    ticks: {
                        autoSkip: false
                    }
                }
            },
            plugins: {
                legend: { display: false }
            }
        }
    });

    driverCharts.line = new Chart(lineCtx, {
        type: 'line',
        data: {
            labels,
            datasets: [{
                label: 'Driver Metrics Trend',
                data: values,
                borderColor: '#0d6efd',
                backgroundColor: 'rgba(13, 110, 253, 0.2)',
                fill: true,
                tension: 0.3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    ticks: {
                        autoSkip: false
                    }
                }
            }
        }
    });

    driverCharts.pie = new Chart(pieCtx, {
        type: 'pie',
        data: {
            labels,
            datasets: [{
                data: values,
                backgroundColor: ['#1f77b4', '#ff7f0e', '#2ca02c', '#17becf']
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
}

async function loadDriverStatistics() {
    try {
        const stats = await getDriverStatsData();
        await loadChartLibrary();
        renderDriverStatisticsCharts(stats);
    } catch (error) {
        console.error('Error loading driver statistics:', error);
        showToast('Failed to load statistics charts', 'error');
    }
}

// Load dashboard stats
async function loadDashboardStats() {
    try {
        const stats = await getDriverStatsData();

        if (responseSucceeded(stats.shipmentsResponse)) {
            document.getElementById('totalShipments').textContent = stats.totalShipments;
            document.getElementById('activeShipment').textContent = stats.currentShipment;
            document.getElementById('completedDeliveries').textContent = stats.completed;
            document.getElementById('totalEarned').textContent = `KES ${stats.totalEarned.toLocaleString()}`;
            
            // Show current active shipment
            const currentActive = stats.shipments.find(s => s.status === 'IN_TRANSIT') || stats.currentShipments[0];
            if (currentActive) {
                currentActiveShipmentId = currentActive.shipmentId;
                displayCurrentShipment(currentActive);
            } else {
                currentActiveShipmentId = null;
                document.getElementById('currentShipmentCard').style.display = 'none';
            }
        }
    } catch (error) {
        console.error('Error loading stats:', error);
    }
}

// Display current shipment
function displayCurrentShipment(shipment) {
    const card = document.getElementById('currentShipmentCard');
    const info = document.getElementById('currentShipmentInfo');
    
    info.innerHTML = `
        <div class="details-grid">
            <p><strong>Shipment ID:</strong> ${shipment.shipmentId}</p>
            <p><strong>Container:</strong> ${shipment.containerNumber}</p>
            <p><strong>Destination:</strong> ${shipment.destinationPort}</p>
            <p><strong>ETA:</strong> ${formatEtaForDisplay(shipment.estimatedArrival)}</p>
        </div>
    `;
    
    card.style.display = 'block';
}

// Load recent shipments
async function loadRecentShipments() {
    try {
        const user = api.getCurrentUser();
        const response = await api.get(`/driver/shipments?driverId=${user.userId}`);
        const shipments = responsePayload(response) || [];
        
        const tbody = document.getElementById('recentShipmentsBody');
        
        if (responseSucceeded(response) && shipments.length > 0) {
            const sorted = sortByLatest(shipments).slice(0, 5);
            tbody.innerHTML = sorted.map(shipment => `
                <tr>
                    <td>${shipment.shipmentId}</td>
                    <td>${shipment.containerNumber}</td>
                    <td>${shipment.destinationPort}</td>
                    <td><span class="badge badge-${getStatusClass(shipment.status)}">${shipment.status}</span></td>
                    <td>
                        <button class="btn btn-small" onclick="viewShipmentDetails('${shipment.shipmentId}')">
                            <i class="fas fa-eye"></i>
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">No shipments found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading shipments:', error);
    }
}

// Load all shipments
async function loadAllShipments() {
    try {
        const user = api.getCurrentUser();
        const response = await api.get(`/driver/shipments?driverId=${user.userId}`);
        const shipments = responsePayload(response) || [];
        
        const tbody = document.getElementById('allShipmentsBody');
        
        if (responseSucceeded(response) && shipments.length > 0) {
            const sorted = sortByLatest(shipments);
            tbody.innerHTML = sorted.map(shipment => `
                <tr>
                    <td>${shipment.shipmentId}</td>
                    <td>${shipment.containerNumber}</td>
                    <td>${shipment.originPort} → ${shipment.destinationPort}</td>
                    <td>${new Date(shipment.createdAt).toLocaleDateString()}</td>
                    <td><span class="badge badge-${getStatusClass(shipment.status)}">${shipment.status}</span></td>
                    <td><span class="badge ${shipment.paymentConfirmed ? 'badge-success' : 'badge-warning'}">${shipment.paymentConfirmed ? 'Paid' : 'Pending'}</span></td>
                    <td>
                        <button class="btn btn-small" onclick="viewShipmentDetails('${shipment.shipmentId}')">
                            <i class="fas fa-eye"></i>
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">No shipments found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading shipments:', error);
    }
}

// Load active shipments for checkout
async function loadActiveShipments() {
    try {
        const user = api.getCurrentUser();
        const response = await api.get(`/driver/shipments?driverId=${user.userId}`);
        const shipments = responsePayload(response) || [];
        
        if (responseSucceeded(response)) {
            const activeShipments = sortByLatest(
                shipments.filter(s => s.status !== 'DELIVERED' && s.status !== 'CANCELLED')
            );
            activeShipmentsForUpdate = activeShipments;
            
            const statusSelect = document.getElementById('statusShipmentSelect');
            
            if (activeShipments.length > 0) {
                const options = activeShipments.map(s =>
                    `<option value="${s.shipmentId}">${s.shipmentId} - ${s.containerNumber}</option>`
                ).join('');
                
                if (statusSelect) statusSelect.innerHTML = '<option value="">Choose shipment...</option>' + options;
            } else {
                if (statusSelect) statusSelect.innerHTML = '<option value="">Choose shipment...</option>';
            }
        }
    } catch (error) {
        console.error('Error loading active shipments:', error);
    }
}

// Load checkout shipments
async function loadCheckoutShipments() {
    const user = api.getCurrentUser();
    if (!user) return;

    try {
        const response = await api.get(`/driver/shipments/delivered-today?driverId=${user.userId}`);
        const shipments = responsePayload(response) || [];
        const checkoutSelect = document.getElementById('checkoutShipmentSelect');
        if (!checkoutSelect) return;

        if (!responseSucceeded(response) || shipments.length === 0) {
            checkoutSelect.innerHTML = '<option value="">No shipment delivered today</option>';
            document.getElementById('checkoutDetails').style.display = 'none';
            showToast('Checkout opens only for shipments delivered today', 'warning');
            navigateToDriverSection('shipments');
            return;
        }

        const sorted = sortByLatest(shipments);
        const options = sorted.map(s =>
            `<option value="${s.shipmentId}">${s.shipmentId} - ${s.containerNumber}</option>`
        ).join('');
        checkoutSelect.innerHTML = '<option value="">Choose shipment...</option>' + options;
    } catch (error) {
        showToast('Unable to load checkout shipments', 'error');
    }
}

// Load status shipments
function loadStatusShipments() {
    loadActiveShipments();
}

async function loadGpsRoutes() {
    const user = api.getCurrentUser();
    if (!user) return;

    try {
        const response = await api.get(`/driver/shipments?driverId=${user.userId}`);
        const shipments = responsePayload(response) || [];
        gpsShipments = shipments.filter((s) =>
            s &&
            s.shipmentId &&
            s.originPort &&
            s.destinationPort &&
            Number(s.distance) > 0 &&
            s.status !== 'DELIVERED' &&
            s.status !== 'CANCELLED'
        );

        const originSelect = document.getElementById('gpsOriginSelect');
        const destinationSelect = document.getElementById('gpsDestinationSelect');
        const routeSelect = document.getElementById('gpsRouteSelect');
        const routesBody = document.getElementById('gpsRoutesBody');

        if (!originSelect || !destinationSelect || !routeSelect || !routesBody) {
            return;
        }

        if (gpsShipments.length === 0) {
            originSelect.innerHTML = '<option value="">No route found</option>';
            destinationSelect.innerHTML = '<option value="">No route found</option>';
            routeSelect.innerHTML = '<option value="">No route found</option>';
            routesBody.innerHTML = '<tr><td colspan="3" class="text-center">No available routes</td></tr>';
            document.getElementById('gpsEstimatedHours').textContent = '-';
            return;
        }

        const origins = [...new Set(gpsShipments.map((s) => s.originPort))].sort();
        const destinations = [...new Set(gpsShipments.map((s) => s.destinationPort))].sort();
        originSelect.innerHTML = '<option value="">Choose origin...</option>' + origins.map((o) => `<option value="${o}">${o}</option>`).join('');
        destinationSelect.innerHTML = '<option value="">Choose destination...</option>' + destinations.map((d) => `<option value="${d}">${d}</option>`).join('');
        routeSelect.innerHTML = '<option value="">Choose route...</option>';
        routesBody.innerHTML = '<tr><td colspan="3" class="text-center">Choose origin and destination</td></tr>';
        applyPendingGpsEtaContext();
    } catch (error) {
        showToast('Failed to load routes', 'error');
    }
}

function applyPendingGpsEtaContext() {
    if (!pendingGpsEtaShipmentId) {
        return;
    }

    const shipment = gpsShipments.find((s) => s.shipmentId === pendingGpsEtaShipmentId);
    if (!shipment) {
        return;
    }

    const originSelect = document.getElementById('gpsOriginSelect');
    const destinationSelect = document.getElementById('gpsDestinationSelect');
    const routeSelect = document.getElementById('gpsRouteSelect');
    if (!originSelect || !destinationSelect || !routeSelect) {
        return;
    }

    originSelect.value = shipment.originPort || '';
    destinationSelect.value = shipment.destinationPort || '';
    refreshGpsRoutesView();
    routeSelect.value = shipment.shipmentId;
    recalculateGpsEta();
}

function refreshGpsRoutesView() {
    const origin = document.getElementById('gpsOriginSelect')?.value || '';
    const destination = document.getElementById('gpsDestinationSelect')?.value || '';
    const routeSelect = document.getElementById('gpsRouteSelect');
    const routesBody = document.getElementById('gpsRoutesBody');
    if (!routeSelect || !routesBody) return;

    const filtered = gpsShipments.filter((s) =>
        (!origin || s.originPort === origin) &&
        (!destination || s.destinationPort === destination)
    );

    if (filtered.length === 0) {
        routeSelect.innerHTML = '<option value="">No route found</option>';
        routesBody.innerHTML = '<tr><td colspan="3" class="text-center">No route found</td></tr>';
        document.getElementById('gpsEstimatedHours').textContent = '-';
        return;
    }

    const sortedRoutes = sortByLatest(filtered);
    routeSelect.innerHTML = '<option value="">Choose route...</option>' + sortedRoutes.map((s) =>
        `<option value="${s.shipmentId}">${s.shipmentId} (${s.originPort} → ${s.destinationPort})</option>`
    ).join('');

    routesBody.innerHTML = sortedRoutes.map((s) => `
        <tr>
            <td>${s.shipmentId}</td>
            <td>${s.originPort} → ${s.destinationPort}</td>
            <td>${Number(s.distance).toLocaleString()}</td>
        </tr>
    `).join('');

    recalculateGpsEta();
}

function recalculateGpsEta() {
    const routeId = document.getElementById('gpsRouteSelect')?.value || '';
    const speed = Number(document.getElementById('gpsSpeedSelect')?.value || 0);
    const etaInput = document.getElementById('gpsEtaInput');
    const durationEl = document.getElementById('gpsEstimatedHours');
    if (!etaInput || !durationEl) return;

    const shipment = gpsShipments.find((s) => s.shipmentId === routeId);
    if (!shipment || speed <= 0) {
        durationEl.textContent = '-';
        return;
    }

    const distance = Number(shipment.distance) || 0;
    const totalHours = distance / speed;
    const wholeHours = Math.floor(totalHours);
    const minutes = Math.round((totalHours - wholeHours) * 60);
    durationEl.textContent = `${wholeHours} hr ${minutes} min`;

    let baseTimeMs = Date.now();
    if (pendingGpsEtaShipmentId === routeId && pendingGpsEtaBaseTime) {
        const parsedBaseTime = new Date(pendingGpsEtaBaseTime).getTime();
        if (!Number.isNaN(parsedBaseTime)) {
            baseTimeMs = parsedBaseTime;
        }
    }

    const etaDate = new Date(baseTimeMs + (totalHours * 60 * 60 * 1000));
    etaInput.value = toDateTimeLocalValue(etaDate);
}

async function updateGpsEta() {
    const routeId = document.getElementById('gpsRouteSelect')?.value || '';
    const estimatedArrival = document.getElementById('gpsEtaInput')?.value?.trim() || '';
    const password = document.getElementById('gpsDriverPassword')?.value?.trim() || '';
    const user = api.getCurrentUser();

    if (!routeId) {
        showToast('Please choose a route', 'warning');
        return;
    }
    if (!estimatedArrival) {
        showToast('ETA is required', 'warning');
        return;
    }
    if (!password) {
        showToast('Driver password is required', 'warning');
        return;
    }

    try {
        const params = new URLSearchParams({
            estimatedArrival,
            driverId: user.userId,
            password
        });
        const response = await api.put(`/driver/shipments/${routeId}/eta/secure?${params.toString()}`);
        if (responseSucceeded(response)) {
            showToast('ETA updated successfully', 'success');
            if (pendingGpsEtaShipmentId === routeId) {
                pendingGpsEtaShipmentId = null;
                pendingGpsEtaBaseTime = null;
            }
            const passwordInput = document.getElementById('gpsDriverPassword');
            if (passwordInput) passwordInput.value = '';
            loadDashboardStats();
            loadRecentShipments();
            loadAllShipments();
        }
    } catch (error) {
        if ((error.message || '').toLowerCase().includes('wrong password')) {
            showToast('Wrong password', 'error');
            navigateToDriverSection('gps');
            return;
        }
        showToast(error.message, 'error');
    }
}

// Load unlock shipments (only DELIVERED in last 30 minutes)
async function loadUnlockShipments() {
    const user = api.getCurrentUser();
    if (!user) return;

    try {
        const response = await api.get(`/driver/shipments/delivered-recent?driverId=${user.userId}`);
        const shipments = responsePayload(response) || [];
        const unlockSelect = document.getElementById('unlockShipmentSelect');
        if (!unlockSelect) return;

        if (responseSucceeded(response) && shipments.length > 0) {
            const sorted = sortByLatest(shipments);
            const options = sorted.map(s =>
                `<option value="${s.shipmentId}">${s.shipmentId} - ${s.containerNumber}</option>`
            ).join('');
            unlockSelect.innerHTML = '<option value="">Choose shipment...</option>' + options;
        } else {
            unlockSelect.innerHTML = '<option value="">No delivered shipment in last 30 minutes</option>';
        }
    } catch (error) {
        console.error('Error loading unlock shipments:', error);
        const unlockSelect = document.getElementById('unlockShipmentSelect');
        if (unlockSelect) {
            unlockSelect.innerHTML = '<option value="">Failed to load shipments</option>';
        }
    }
}

// Load payment history
async function loadPaymentHistory() {
    try {
        const user = api.getCurrentUser();
        const response = await api.get(`/driver/payments?driverId=${user.userId}`);
        const payments = sortByLatest(responsePayload(response) || []);
        const earningsResponse = await api.get(`/driver/earnings?driverId=${user.userId}`);
        const earnings = responsePayload(earningsResponse) || {};
        
        const paymentTableHeadRow = document.querySelector('#paymentHistory thead tr');
        if (paymentTableHeadRow) {
            paymentTableHeadRow.innerHTML = `
                <th>Driver ID</th>
                <th>Shipment ID</th>
                <th>Date</th>
                <th>Amount</th>
                <th>Paid By</th>
            `;
        }

        const tbody = document.getElementById('paymentHistoryBody');
        const earningsBody = document.getElementById('driverEarningsBody');
        const toAmount = (value) => Number(value) || 0;
        const parsePaymentDate = (value) => {
            const parsed = new Date(value);
            return Number.isNaN(parsed.getTime()) ? null : parsed;
        };
        const now = new Date();
        const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const weeklyTotal = payments.reduce((sum, payment) => {
            const date = parsePaymentDate(payment.date);
            if (!date || date < weekStart) return sum;
            return sum + toAmount(payment.amountPaid);
        }, 0);
        const monthlyTotal = payments.reduce((sum, payment) => {
            const date = parsePaymentDate(payment.date);
            if (!date || date < monthStart) return sum;
            return sum + toAmount(payment.amountPaid);
        }, 0);
        const monthlyEarnings = toAmount(earnings.monthlyEarnings ?? earnings.monthlyPay);
        const monthlyPay = toAmount(earnings.monthlyPay ?? earnings.monthlyEarnings);
        const allowance = toAmount(earnings.allowance);
        
        if (responseSucceeded(response) && payments.length > 0) {
            tbody.innerHTML = payments.map(payment => `
                <tr>
                    <td>${payment.driverId || '-'}</td>
                    <td>${payment.shipmentId || '-'}</td>
                    <td>${payment.date ? new Date(payment.date).toLocaleDateString() : '-'}</td>
                    <td>KES ${(Number(payment.amountPaid) || 0).toLocaleString()}</td>
                    <td>${payment.paidBy || '-'}</td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">No payment history found</td></tr>';
        }

        if (earningsBody) {
            earningsBody.innerHTML = `
                <tr>
                    <td>KES ${monthlyEarnings.toLocaleString()}</td>
                    <td>KES ${monthlyPay.toLocaleString()}</td>
                    <td>KES ${allowance.toLocaleString()}</td>
                    <td>KES ${weeklyTotal.toLocaleString()}</td>
                    <td>KES ${monthlyTotal.toLocaleString()}</td>
                </tr>
            `;
        }
    } catch (error) {
        console.error('Error loading payments:', error);
    }
}

// Show shipment details when selected for checkout
document.getElementById('checkoutShipmentSelect')?.addEventListener('change', async function() {
    const shipmentId = this.value;
    
    if (shipmentId) {
        try {
            const response = await api.get(`/shipments/${shipmentId}`);
            const shipmentData = responsePayload(response);
            
            if (responseSucceeded(response) && shipmentData) {
                const s = shipmentData;
                document.getElementById('checkoutShipmentId').textContent = s.shipmentId;
                document.getElementById('checkoutContainer').textContent = s.containerNumber;
                document.getElementById('checkoutOrigin').textContent = s.originPort;
                document.getElementById('checkoutDestination').textContent = s.destinationPort;
                document.getElementById('checkoutDistance').textContent = s.distance;
                document.getElementById('checkoutCost').textContent = s.cost.toLocaleString();
                
                document.getElementById('checkoutDetails').style.display = 'block';
            }
        } catch (error) {
            showToast('Error loading shipment details', 'error');
        }
    } else {
        document.getElementById('checkoutDetails').style.display = 'none';
    }
});

// Confirm checkout
async function confirmCheckout() {
    const shipmentId = document.getElementById('checkoutShipmentId').textContent;
    const user = api.getCurrentUser();
    
    try {
        const response = await api.post(`/driver/shipments/${shipmentId}/checkout?driverId=${user.userId}`);
        
        if (responseSucceeded(response)) {
            showToast('Shipment checked out successfully!', 'success');
            document.getElementById('checkoutShipmentSelect').value = '';
            document.getElementById('checkoutDetails').style.display = 'none';
            loadDashboardStats();
            loadRecentShipments();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

// Get current location using GPS
function getCurrentLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            function(position) {
                document.getElementById('latitude').value = position.coords.latitude;
                document.getElementById('longitude').value = position.coords.longitude;
                
                // Reverse geocoding to get address
                fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${position.coords.latitude}&lon=${position.coords.longitude}`)
                    .then(response => response.json())
                    .then(data => {
                        document.getElementById('locationAddress').value = data.display_name;
                    });
                
                showToast('Location captured successfully', 'success');
            },
            function(error) {
                showToast('Error getting location: ' + error.message, 'error');
            }
        );
    } else {
        showToast('Geolocation not supported', 'error');
    }
}

// Update shipment status
async function updateShipmentStatus() {
    const shipmentSelect = document.getElementById('statusShipmentSelect');
    const shipmentId = shipmentSelect.value;
    const status = document.getElementById('shipmentStatus').value;
    const latitude = document.getElementById('latitude').value;
    const longitude = document.getElementById('longitude').value;
    const address = document.getElementById('locationAddress').value;
    
    if (!shipmentId) {
        showToast('Please select a shipment', 'warning');
        return;
    }

    const selectedShipment = activeShipmentsForUpdate.find(s => s.shipmentId === shipmentId);
    if (selectedShipment?.status === 'IN_TRANSIT' && status === 'PENDING') {
        showToast('Once a shipment is IN_TRANSIT, it cannot be set back to PENDING.', 'warning');
        return;
    }
    if (
        status === 'DELIVERED' &&
        (
            !selectedShipment ||
            selectedShipment.status !== 'IN_TRANSIT' ||
            !selectedShipment.paymentConfirmed
        )
    ) {
        showToast('You can mark as DELIVERED only when status is IN_TRANSIT and payment is confirmed', 'warning');
        return;
    }
    
    try {
        // Update status
        const params = new URLSearchParams({
            status: status
        });
        const statusResponse = await api.put(`/driver/shipments/${shipmentId}/status?${params.toString()}`);
        
        // Update location if available
        if (latitude && longitude) {
            await api.post('/tracking/shipments/' + shipmentId + '/location', {
                latitude: parseFloat(latitude),
                longitude: parseFloat(longitude),
                address: address
            });
        }
        
        if (responseSucceeded(statusResponse)) {
            showToast('Shipment status updated successfully', 'success');
            if (status === 'IN_TRANSIT') {
                const updatedShipment = responsePayload(statusResponse) || {};
                pendingGpsEtaShipmentId = shipmentId;
                pendingGpsEtaBaseTime = updatedShipment.updatedAt || new Date().toISOString();
            }
            
            // Clear form
            shipmentSelect.value = '';
            document.getElementById('shipmentStatus').value = 'PENDING';
            document.getElementById('latitude').value = '';
            document.getElementById('longitude').value = '';
            document.getElementById('locationAddress').value = '';
            
            if (status === 'IN_TRANSIT') {
                setTimeout(() => navigateToDriverSection('gps'), 500);
                return;
            }

            // Refresh data
            loadDashboardStats();
            loadRecentShipments();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

// Request unlock code
async function requestUnlockCode() {
    const shipmentId = document.getElementById('unlockShipmentSelect').value;
    const user = api.getCurrentUser();
    
    if (!shipmentId) {
        showToast('Please select a shipment', 'warning');
        return;
    }
    
    try {
        const response = await api.post(`/driver/shipments/${shipmentId}/request-code?driverId=${user.userId}`);
        const data = responsePayload(response) || {};
        
        if (responseSucceeded(response)) {
            document.getElementById('unlockCodeDisplay').textContent = data.unlockCode;
            document.getElementById('unlockCodeResult').style.display = 'block';
            if (unlockCodeHideTimeoutId) {
                clearTimeout(unlockCodeHideTimeoutId);
            }
            unlockCodeHideTimeoutId = setTimeout(() => {
                document.getElementById('unlockCodeDisplay').textContent = '';
                document.getElementById('unlockCodeResult').style.display = 'none';
                unlockCodeHideTimeoutId = null;
            }, 3000);
            showToast('Unlock code received', 'success');
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

// Copy unlock code
function copyUnlockCode() {
    const code = document.getElementById('unlockCodeDisplay').textContent;
    if (!code || !code.trim()) {
        showToast('Request unlock code again', 'warning');
        return;
    }
    navigator.clipboard.writeText(code);
    showToast('Code copied to clipboard', 'success');
}

// View shipment details
async function viewShipmentDetails(shipmentId) {
    try {
        const response = await api.get(`/shipments/${shipmentId}`);
        const shipment = responsePayload(response);

        if (!responseSucceeded(response) || !shipment) {
            showToast('Shipment details not found', 'error');
            return;
        }

        document.getElementById('driverDetailsShipmentId').textContent = shipment.shipmentId || '-';
        document.getElementById('driverDetailsContainer').textContent = shipment.containerNumber || '-';
        document.getElementById('driverDetailsOrigin').textContent = shipment.originPort || '-';
        document.getElementById('driverDetailsDestination').textContent = shipment.destinationPort || '-';
        document.getElementById('driverDetailsStatus').textContent = shipment.status || '-';
        document.getElementById('driverDetailsDistance').textContent = shipment.distance ?? '-';
        document.getElementById('driverDetailsCost').textContent = shipment.cost != null
            ? `KES ${Number(shipment.cost).toLocaleString()}`
            : '-';
        document.getElementById('driverDetailsEta').textContent = formatEtaForDisplay(shipment.estimatedArrival);
        document.getElementById('driverDetailsCreatedAt').textContent = shipment.createdAt
            ? new Date(shipment.createdAt).toLocaleString()
            : '-';
        document.getElementById('driverShipmentDetailsModal').classList.add('active');
    } catch (error) {
        showToast('Error loading shipment details', 'error');
    }
}

function closeDriverShipmentDetailsModal() {
    document.getElementById('driverShipmentDetailsModal')?.classList.remove('active');
}

// Helper function
function getStatusClass(status) {
    switch(status) {
        case 'PENDING': return 'warning';
        case 'ASSIGNED': return 'info';
        case 'IN_TRANSIT': return 'primary';
        case 'DELIVERED': return 'success';
        default: return 'secondary';
    }
}

function applyStatusUpdateRules(selectedShipment) {
    const statusSelect = document.getElementById('shipmentStatus');
    if (!statusSelect) {
        return;
    }
    const pendingOption = statusSelect.querySelector('option[value="PENDING"]');
    const currentStatus = String(selectedShipment?.status || 'PENDING').toUpperCase();

    if (pendingOption) {
        pendingOption.disabled = currentStatus === 'IN_TRANSIT' || currentStatus === 'DELIVERED';
    }

    if ((currentStatus === 'IN_TRANSIT' || currentStatus === 'DELIVERED') && statusSelect.value === 'PENDING') {
        statusSelect.value = currentStatus;
    }
}

// Logout
function logout() {
    stopDriverAutoLocationUpdates();
    api.logout();
    window.location.href = '/';
}

// Show toast
function showToast(message, type) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
        const activeSection = getDriverSectionFromPath();
        const skipAutoRefresh = activeSection === 'unlock' || activeSection === 'updates' || activeSection === 'gps';
        if (!skipAutoRefresh && !window.__portlinkInterfaceRefreshScheduled) {
            window.__portlinkInterfaceRefreshScheduled = true;
            setTimeout(() => window.location.reload(), 500);
        }
    }, 3000);
}

// Initialize location modal map
let locationMap;
let locationMarker;

function openLocationModal() {
    document.getElementById('locationModal').classList.add('active');
    
    setTimeout(() => {
        if (!locationMap) {
            locationMap = L.map('locationMap').setView([-1.2921, 36.8219], 13);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '© OpenStreetMap contributors'
            }).addTo(locationMap);
        }
        
        locationMap.on('click', function(e) {
            if (locationMarker) {
                locationMap.removeLayer(locationMarker);
            }
            
            locationMarker = L.marker(e.latlng).addTo(locationMap);
            
            document.getElementById('latitude').value = e.latlng.lat;
            document.getElementById('longitude').value = e.latlng.lng;
        });
    }, 100);
}

function closeLocationModal() {
    document.getElementById('locationModal').classList.remove('active');
}

function confirmLocation() {
    closeLocationModal();
    showToast('Location confirmed', 'success');
}

function startDriverAutoLocationUpdates() {
    if (autoLocationIntervalId) {
        return;
    }

    autoLocationIntervalId = setInterval(() => {
        if (!currentActiveShipmentId || !navigator.geolocation) {
            return;
        }

        navigator.geolocation.getCurrentPosition(
            async (position) => {
                try {
                    const address = document.getElementById('locationAddress')?.value?.trim() || 'GPS auto update';
                    await api.post(`/tracking/shipments/${currentActiveShipmentId}/location`, {
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude,
                        address: address
                    });
                } catch (error) {
                    console.error('Auto GPS update failed:', error);
                }
            },
            () => {
                // Ignore occasional GPS errors to avoid user interruption.
            },
            {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 60000
            }
        );
    }, 120000);
}

function stopDriverAutoLocationUpdates() {
    if (!autoLocationIntervalId) {
        return;
    }
    clearInterval(autoLocationIntervalId);
    autoLocationIntervalId = null;
}

window.addEventListener('click', (event) => {
    const modal = document.getElementById('driverShipmentDetailsModal');
    if (modal && event.target === modal) {
        closeDriverShipmentDetailsModal();
    }
});

document.getElementById('statusShipmentSelect')?.addEventListener('change', function() {
    const updateForm = document.getElementById('statusUpdateForm');
    if (updateForm) {
        updateForm.style.display = this.value ? 'block' : 'none';
    }

    const shipmentId = this.value;
    const selectedShipment = activeShipmentsForUpdate.find(s => s.shipmentId === shipmentId);
    const statusSelect = document.getElementById('shipmentStatus');
    if (statusSelect) {
        statusSelect.value = selectedShipment?.status || 'PENDING';
    }
    applyStatusUpdateRules(selectedShipment);
});

document.getElementById('gpsOriginSelect')?.addEventListener('change', refreshGpsRoutesView);
document.getElementById('gpsDestinationSelect')?.addEventListener('change', refreshGpsRoutesView);
document.getElementById('gpsRouteSelect')?.addEventListener('change', recalculateGpsEta);
document.getElementById('gpsSpeedSelect')?.addEventListener('change', recalculateGpsEta);

