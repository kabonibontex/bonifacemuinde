let customerPageInitialized = false;
const VALID_SECTIONS = ['dashboard', 'book', 'payments', 'track', 'history', 'receipt'];
const PORT_LOCATION_MAP = {
    Mombasa: 'Mombasa Port, Mombasa, Kenya',
    Lamu: 'Lamu Port, Lamu, Kenya',
    Kilindini: 'Kilindini Harbour, Mombasa, Kenya',
    'Nairobi ICD': 'Nairobi Inland Container Depot, Nairobi, Kenya',
    Kisumu: 'Kisumu Port, Kisumu, Kenya',
    Eldoret: 'Eldoret, Kenya'
};
const COST_PER_KM = 100;
let googleMapsLoadPromise = null;
let googleMapsConfigWarningShown = false;
let sectionRefreshTimer = null;
let sectionRefreshInFlight = false;
let bookingMap = null;
let bookingRouteLayer = null;
let bookingOriginMarker = null;
let bookingDestinationMarker = null;
let bookingSearchMarker = null;
let bookingRouteRequestId = 0;
let selectedPaymentShipmentId = null;
let receiptShipmentsCache = [];
let currentReceiptData = null;
let trackingClient = null;
let trackingSubscription = null;
let trackingConnectPromise = null;
let trackingShipmentId = null;
let trackingMap = null;
let trackingMarker = null;
let trackingPollingTimer = null;
const PAYMENT_STATUS = {
    PENDING: 'PENDING',
    PAID: 'PAID',
    FAILED: 'FAILED'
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

function getSectionFromPath() {
    const params = new URLSearchParams(window.location.search);
    const querySection = (params.get('section') || '').toLowerCase();
    if (VALID_SECTIONS.includes(querySection)) return querySection;

    const hashSection = (window.location.hash || '').replace('#', '').toLowerCase();
    if (VALID_SECTIONS.includes(hashSection)) return hashSection;

    return 'dashboard';
}

function setSectionInUrl(section, extraParams = {}) {
    const url = new URL(window.location.href);
    url.searchParams.set('section', section);

    if (section !== 'track') {
        url.searchParams.delete('shipmentId');
    }

    Object.keys(extraParams).forEach((key) => {
        if (extraParams[key] === null || extraParams[key] === undefined || extraParams[key] === '') {
            url.searchParams.delete(key);
        } else {
            url.searchParams.set(key, extraParams[key]);
        }
    });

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
function initializeCustomerPage() {
    if (customerPageInitialized) {
        return;
    }
    customerPageInitialized = true;

    if (!api.isAuthenticated() || api.getCurrentUser()?.role !== 'CUSTOMER') {
        window.location.href = '/login';
        return;
    }

    setupMobileSidebar();

    const currentSection = getSectionFromPath();
    loadCustomerData();
    showSection(currentSection);
    loadSectionData(currentSection);
    showFlashMessageIfAny();
    startSectionAutoRefresh();
    setupShipmentDetailsModal();

    setupDistanceCalculator();
    setupProfileModal();
    setupReceiptSection();
}

function setupShipmentDetailsModal() {
    window.addEventListener('click', (event) => {
        const modal = document.getElementById('shipmentDetailsModal');
        if (modal && event.target === modal) {
            closeShipmentDetailsModal();
        }
    });
}

function showFlashMessageIfAny() {
    const flashMessage = sessionStorage.getItem('customer_flash_message');
    const flashType = sessionStorage.getItem('customer_flash_type') || 'success';
    if (!flashMessage) return;

    sessionStorage.removeItem('customer_flash_message');
    sessionStorage.removeItem('customer_flash_type');
    showToast(flashMessage, flashType);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeCustomerPage);
} else {
    initializeCustomerPage();
}

// Load customer info
function loadCustomerData() {
    const user = api.getCurrentUser();
    if (user) {
        document.getElementById('customerName').textContent = user.fullName;
        document.getElementById('welcomeCustomer').textContent = user.fullName;
        applyAvatarToElement(document.getElementById('customerAvatar'), user.avatarBase64, user.fullName);
    }
}

window.loadReceiptDetails = loadReceiptDetails;
window.printReceipt = printReceipt;

function showSection(section) {
    document.querySelectorAll('.sidebar-menu a').forEach(link => {
        link.classList.remove('active');
    });

    const activeLink = document.querySelector(`.sidebar-menu a[data-section="${section}"]`);
    if (activeLink) {
        activeLink.classList.add('active');
    }

    document.querySelectorAll('.dashboard-section').forEach(s => {
        s.classList.remove('active');
    });

    const sectionEl = document.getElementById(`${section}-section`);
    if (sectionEl) {
        sectionEl.classList.add('active');
    }

    if (section !== 'track') {
        teardownTrackingSubscription();
    }
}

function navigateToSection(section) {
    const safeSection = VALID_SECTIONS.includes(section) ? section : 'dashboard';
    setSectionInUrl(safeSection);
    showSection(safeSection);
    loadSectionData(safeSection);
    return false;
}

function loadSectionData(section) {
    if (section === 'track') {
        const shipmentId = new URLSearchParams(window.location.search).get('shipmentId');
        loadTrackShipmentOptions(shipmentId || '');
    }
    if (section === 'book') {
        refreshBookingMapDisplay();
    }
    if (section === 'receipt') {
        loadReceiptShipmentOptions();
    }

    refreshSectionData(section);
    window.location.hash = section;
    showSection(section);
    if (section === 'book') {
        setTimeout(refreshBookingMapDisplay, 80);
    }
}

function refreshSectionData(section) {
    if (section === 'dashboard') {
        loadDashboardStats();
        loadRecentShipments();
    } else if (section === 'payments') {
        loadPendingPayments();
    } else if (section === 'history') {
        loadShipmentHistory();
    } else if (section === 'track') {
        const shipmentId = new URLSearchParams(window.location.search).get('shipmentId') || '';
        loadTrackShipmentOptions(shipmentId);
    } else if (section === 'receipt') {
        loadReceiptShipmentOptions();
    }
}

function setupReceiptSection(retryCount = 0) {
    const select = document.getElementById('receiptShipmentSelect');
    if (!select) {
        if (retryCount < 5) {
            setTimeout(() => setupReceiptSection(retryCount + 1), 200);
        }
        return;
    }

    if (select.dataset.receiptReady === 'true') {
        return;
    }
    select.dataset.receiptReady = 'true';

    select.addEventListener('change', () => {
        const selection = select.value;
        if (selection) {
            loadReceiptDetails();
        } else {
            resetReceiptPreview();
        }
    });
}

function setTrackingLiveStatus(state, message) {
    const statusEl = document.getElementById('trackingLiveStatus');
    if (!statusEl) return;
    statusEl.classList.remove('is-live', 'is-reconnecting', 'is-polling');
    if (state === 'live') {
        statusEl.classList.add('is-live');
        statusEl.textContent = message || 'Live updates';
    } else if (state === 'reconnecting') {
        statusEl.classList.add('is-reconnecting');
        statusEl.textContent = message || 'Reconnecting...';
    } else if (state === 'polling') {
        statusEl.classList.add('is-polling');
        statusEl.textContent = message || 'Polling updates';
    } else {
        statusEl.textContent = message || 'Live updates';
    }
}

function stopTrackingPolling() {
    if (trackingPollingTimer) {
        clearInterval(trackingPollingTimer);
        trackingPollingTimer = null;
    }
}

async function fetchLatestLocation(shipmentId) {
    if (!shipmentId) return;
    try {
        const response = await api.get(`/tracking/shipments/${shipmentId}/location`);
        if (response && response.latitude !== undefined) {
            updateTrackingMap(response);
        }
    } catch (error) {
        console.error('Failed to fetch latest location:', error);
    }
}

function startTrackingPolling(shipmentId) {
    if (!shipmentId || trackingPollingTimer) return;
    setTrackingLiveStatus('polling');
    fetchLatestLocation(shipmentId);
    trackingPollingTimer = setInterval(() => {
        fetchLatestLocation(shipmentId);
    }, 8000);
}

function getTrackingWsUrl() {
    const configured = window.__API_BASE_URL__ || localStorage.getItem('API_BASE_URL');
    const baseUrl = configured ? String(configured).replace(/\/api\/?$/, '') : window.location.origin;
    return `${baseUrl}/ws`;
}

function ensureTrackingClient() {
    if (trackingClient && trackingClient.connected) {
        return Promise.resolve(trackingClient);
    }

    if (trackingConnectPromise) {
        return trackingConnectPromise;
    }

    trackingConnectPromise = new Promise((resolve, reject) => {
        if (!window.SockJS || !window.StompJs) {
            reject(new Error('WebSocket libraries not loaded.'));
            return;
        }

        const client = new StompJs.Client({
            webSocketFactory: () => new SockJS(getTrackingWsUrl()),
            reconnectDelay: 5000,
            onConnect: () => {
                trackingClient = client;
                setTrackingLiveStatus('live');
                stopTrackingPolling();
                resolve(client);
            },
            onStompError: (frame) => {
                console.error('Tracking socket error:', frame?.headers?.message || frame?.body || frame);
                setTrackingLiveStatus('reconnecting');
                if (trackingShipmentId) {
                    startTrackingPolling(trackingShipmentId);
                }
            },
            onWebSocketClose: () => {
                trackingSubscription = null;
                setTrackingLiveStatus('reconnecting');
                if (trackingShipmentId) {
                    startTrackingPolling(trackingShipmentId);
                }
            }
        });

        client.debug = () => {};
        client.onWebSocketError = (event) => {
            console.error('Tracking socket connection error:', event);
            setTrackingLiveStatus('reconnecting');
            if (trackingShipmentId) {
                startTrackingPolling(trackingShipmentId);
            }
        };
        client.activate();
    });

    return trackingConnectPromise;
}

async function subscribeToTracking(shipmentId) {
    if (!shipmentId) return;

    try {
        const client = await ensureTrackingClient();
        if (trackingSubscription) {
            trackingSubscription.unsubscribe();
        }
        trackingShipmentId = shipmentId;
        if (client.connected) {
            setTrackingLiveStatus('live');
            stopTrackingPolling();
        } else {
            setTrackingLiveStatus('reconnecting');
            startTrackingPolling(shipmentId);
        }
        trackingSubscription = client.subscribe(`/topic/shipment/${shipmentId}`, (message) => {
            if (!message?.body) return;
            try {
                const payload = JSON.parse(message.body);
                updateTrackingMap(payload);
            } catch (error) {
                console.error('Failed to parse tracking payload', error);
            }
        });
    } catch (error) {
        console.error('Failed to subscribe to tracking updates:', error);
        startTrackingPolling(shipmentId);
    }
}

function teardownTrackingSubscription() {
    if (trackingSubscription) {
        trackingSubscription.unsubscribe();
        trackingSubscription = null;
    }
    trackingShipmentId = null;
    stopTrackingPolling();
}

function resetTrackingMap() {
    if (trackingMap) {
        trackingMap.remove();
        trackingMap = null;
    }
    trackingMarker = null;
    const infoEl = document.getElementById('locationInfo');
    if (infoEl) {
        infoEl.innerHTML = '';
    }
}

async function loadReceiptShipmentOptions() {
    const select = document.getElementById('receiptShipmentSelect');
    if (!select) return;

    try {
        const response = await api.get('/customer/shipments');
        const shipments = response?.success && Array.isArray(response.data) ? response.data : [];
        receiptShipmentsCache = shipments;

        if (shipments.length === 0) {
            select.innerHTML = '<option value="">No shipments available</option>';
            resetReceiptPreview('No shipments found for your account.');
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
        resetReceiptPreview('Unable to load shipments for receipts.');
    }
}

function resetReceiptPreview(message = 'Select a shipment to view its receipt.') {
    currentReceiptData = null;
    updateReceiptStatus(message, false);
    updateReceiptFields({
        customerName: '-',
        customerPhone: '-',
        customerEmail: '-',
        shipmentId: '-',
        amountPaid: '-',
        paymentId: '-',
        timePaid: '-',
        originPort: '-',
        destinationPort: '-',
        driverName: '-',
        driverPhone: '-',
        truckPlate: '-'
    });
    updateReceiptActions(false);
}

function updateReceiptFields(data) {
    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) {
            el.textContent = value;
        }
    };

    setText('receiptCustomerName', data.customerName);
    setText('receiptCustomerPhone', data.customerPhone);
    setText('receiptCustomerEmail', data.customerEmail);
    setText('receiptShipmentId', data.shipmentId);
    setText('receiptAmountPaid', data.amountPaid);
    setText('receiptPaymentId', data.paymentId);
    setText('receiptTimePaid', data.timePaid);
    setText('receiptOriginPort', data.originPort);
    setText('receiptDestinationPort', data.destinationPort);
    setText('receiptDriverName', data.driverName);
    setText('receiptDriverPhone', data.driverPhone);
    setText('receiptTruckPlate', data.truckPlate);
}

function updateReceiptStatus(message, ready) {
    const status = document.getElementById('receiptStatus');
    const badge = document.getElementById('receiptEligibilityBadge');
    if (status) {
        status.textContent = message;
    }
    if (badge) {
        badge.textContent = ready ? 'Ready' : 'Pending';
        badge.classList.toggle('is-ready', !!ready);
    }
}

function updateReceiptActions(isReady) {
    const printBtn = document.getElementById('receiptPrintBtn');
    if (printBtn) printBtn.disabled = !isReady;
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

function formatKes(amount) {
    if (amount === '-' || amount === null || amount === undefined) return '-';
    const numeric = Number(amount);
    if (Number.isNaN(numeric)) return '-';
    return `KES ${numeric.toLocaleString()}`;
}

function resolvePaymentId(payment) {
    return payment?.paymentId || payment?.mpesaReceiptNumber || payment?.checkoutRequestId || payment?.id || '-';
}

function getReceiptEligibility(shipment, payment) {
    const hasDriver = !!(shipment?.driverId || shipment?.driverName);
    const hasTruck = !!(shipment?.truckId || shipment?.truckPlateNumber);
    const assigned = hasDriver && hasTruck;
    const paymentStatus = normalizePaymentStatus(payment?.status);
    const paymentReady = shipment?.paymentConfirmed || paymentStatus === PAYMENT_STATUS.PAID;
    return {
        assigned,
        paymentReady,
        ready: assigned && paymentReady
    };
}

async function loadReceiptDetails() {
    const select = document.getElementById('receiptShipmentSelect');
    if (!select) return;
    const shipmentId = select.value;
    if (!shipmentId) {
        resetReceiptPreview();
        return;
    }

    try {
        let shipment = receiptShipmentsCache.find((item) => item.shipmentId === shipmentId);
        if (!shipment) {
            const response = await api.get('/customer/shipments');
            shipment = response?.success && Array.isArray(response.data)
                ? response.data.find((item) => item.shipmentId === shipmentId)
                : null;
        }

        if (!shipment) {
            resetReceiptPreview('Shipment not found. Please select another shipment.');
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

        const user = api.getCurrentUser() || {};
        const eligibility = getReceiptEligibility(shipment, payment);
        const amountPaid = payment?.amount ?? shipment?.cost ?? '-';
        const receiptData = {
            customerName: user.fullName || 'Customer',
            customerPhone: user.phoneNumber || '-',
            customerEmail: user.email || '-',
            shipmentId: shipment.shipmentId || '-',
            amountPaid: formatKes(amountPaid),
            paymentId: resolvePaymentId(payment),
            timePaid: formatReceiptDateTime(payment?.paymentDate),
            originPort: shipment.originPort || '-',
            destinationPort: shipment.destinationPort || '-',
            driverName: shipment.driverName || 'Not assigned',
            driverPhone: shipment.driverPhoneNumber || 'Not assigned',
            truckPlate: shipment.truckPlateNumber || 'Not assigned',
            ready: eligibility.ready,
            assigned: eligibility.assigned,
            paymentReady: eligibility.paymentReady
        };

        currentReceiptData = receiptData;
        updateReceiptFields(receiptData);
        updateReceiptActions(receiptData.ready);

        if (receiptData.ready) {
            updateReceiptStatus('Receipt ready for print or download.', true);
        } else {
            updateReceiptStatus('Receipt will be available once payment is confirmed and driver/truck are assigned.', false);
        }
    } catch (error) {
        resetReceiptPreview('Failed to load receipt details.');
    }
}

function escapeReceiptHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function buildReceiptDocument(data) {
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
    .header { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 10px; margin-bottom: 16px; text-align: left; background: #0f2453; color: #f9fafb; padding: 16px; border-radius: 12px; }
    .brand { max-width: 360px; }
    .brand-name { font-size: 20px; font-weight: 700; color: #f9fafb; }
    .brand-subtitle { font-size: 12px; color: #e5e7eb; margin-top: 4px; }
    .label { text-transform: uppercase; letter-spacing: 0.08em; font-size: 12px; color: #6b7280; margin: 0 0 6px; font-family: "Times New Roman", Times, serif; }
    .header h2 { margin: 0; font-family: "Times New Roman", Times, serif; text-align: left; }
    .badge { padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #10b981; color: white; }
    .list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px 18px; }
    .list li { font-size: 14px; color: #111827; }
    .list li .label-text { font-weight: 700; color: #374151; }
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
      <p class="label">Receipt For Shipment</p>
      <h2>${safe(data.shipmentId)}</h2>
      <div class="badge">Paid & Assigned</div>
    </div>
    <ul class="list">
      <li><span class="label-text">Customer Name:</span> ${safe(data.customerName)}</li>
      <li><span class="label-text">Customer Phone:</span> ${safe(data.customerPhone)}</li>
      <li><span class="label-text">Customer Email:</span> ${safe(data.customerEmail)}</li>
      <li><span class="label-text">Amount Paid:</span> ${safe(data.amountPaid)}</li>
      <li><span class="label-text">Payment ID:</span> ${safe(data.paymentId)}</li>
      <li><span class="label-text">Time Paid:</span> ${safe(data.timePaid)}</li>
      <li><span class="label-text">Origin Port:</span> ${safe(data.originPort)}</li>
      <li><span class="label-text">Destination Port:</span> ${safe(data.destinationPort)}</li>
      <li><span class="label-text">Driver Name:</span> ${safe(data.driverName)}</li>
      <li><span class="label-text">Driver Phone:</span> ${safe(data.driverPhone)}</li>
      <li><span class="label-text">Truck Plate No:</span> ${safe(data.truckPlate)}</li>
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

function printReceipt() {
    if (!currentReceiptData?.ready) {
        showToast('Receipt is not available yet.', 'warning');
        return;
    }

    const html = buildReceiptDocument(currentReceiptData);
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


async function loadTrackShipmentOptions(preselectedShipmentId = '') {
    const trackSelect = document.getElementById('trackShipmentId');
    if (!trackSelect) return;

    try {
        const response = await api.get('/customer/shipments');
        const shipments = response?.success && Array.isArray(response.data) ? response.data : [];

        const trackableShipments = shipments.filter((shipment) => {
            const statusLabel = getCustomerShipmentStatusLabel(shipment);
            return statusLabel !== 'DELIVERED' && shipment?.status !== 'DELIVERED';
        });

        if (trackableShipments.length === 0) {
            trackSelect.innerHTML = '<option value="">No active shipments found</option>';
            document.getElementById('trackingResult').style.display = 'none';
            return;
        }

        const sorted = sortByLatest(trackableShipments);

        trackSelect.innerHTML = '<option value="">Select a booked shipment</option>' + sorted.map((shipment) => `
            <option value="${shipment.shipmentId}">
                ${shipment.shipmentId} - ${shipment.containerNumber}
            </option>
        `).join('');

        if (preselectedShipmentId) {
            const match = sorted.some((shipment) => shipment.shipmentId === preselectedShipmentId);
            if (match) {
                trackSelect.value = preselectedShipmentId;
                await trackShipmentById(preselectedShipmentId);
            }
        }
    } catch (error) {
        trackSelect.innerHTML = '<option value="">Could not load shipments</option>';
        console.error('Error loading track shipment options:', error);
    }
}

function startSectionAutoRefresh() {
    if (sectionRefreshTimer) {
        clearInterval(sectionRefreshTimer);
    }

    sectionRefreshTimer = setInterval(async () => {
        if (document.hidden || sectionRefreshInFlight) {
            return;
        }

        const activeSection = getSectionFromPath();
        if (!['dashboard', 'payments', 'history'].includes(activeSection)) {
            return;
        }

        sectionRefreshInFlight = true;
        try {
            await refreshSectionData(activeSection);
        } finally {
            sectionRefreshInFlight = false;
        }
    }, 10000);
}

// Load dashboard stats
async function loadDashboardStats() {
    try {
        const response = await api.get('/customer/shipments');

        if (response.success) {
            const shipments = response.data;
            const total = shipments.length;
            const active = shipments.filter(s => {
                const label = getCustomerShipmentStatusLabel(s);
                return label === 'ASSIGNED' || label === 'IN_TRANSIT';
            }).length;
            const delivered = shipments.filter(s => s.status === 'DELIVERED').length;
            const totalSpent = shipments
                .filter(s => s.paymentConfirmed)
                .reduce((sum, s) => sum + s.cost, 0);

            document.getElementById('totalShipments').textContent = total;
            document.getElementById('activeShipments').textContent = active;
            document.getElementById('deliveredShipments').textContent = delivered;
            document.getElementById('totalSpent').textContent = `KES ${totalSpent.toLocaleString()}`;
        }
    } catch (error) {
        console.error('Error loading stats:', error);
    }
}

// Load recent shipments
async function loadRecentShipments() {
    try {
        const response = await api.get('/customer/shipments');
        const tbody = document.getElementById('recentShipmentsBody');

        if (response.success && response.data.length > 0) {
            const recent = sortByLatest(response.data);
            const rows = await Promise.all(recent.map(async (shipment) => {
                const paymentStatus = shipment.paymentConfirmed
                    ? PAYMENT_STATUS.PAID
                    : await getPaymentStatusForShipment(shipment.shipmentId);
                const dashboardPaymentLabel = getDashboardPaymentLabel(paymentStatus);
                const dashboardStage = getDashboardShipmentStage(shipment, paymentStatus);

                return `
                <tr>
                    <td>${shipment.shipmentId}</td>
                    <td>${shipment.containerNumber}</td>
                    <td>${shipment.originPort}</td>
                    <td>${shipment.destinationPort}</td>
                    <td><span class="badge badge-${getStatusClass(dashboardPaymentLabel)}">${dashboardPaymentLabel}</span></td>
                    <td><span class="badge badge-${getStatusClass(dashboardStage)}">${formatShipmentStatusLabel(dashboardStage)}</span></td>
                    <td>
                        <button class="btn btn-small" onclick="viewShipmentDetails('${shipment.shipmentId}')">
                            <i class="fas fa-eye"></i>
                        </button>
                        <button class="btn btn-small" onclick="trackShipmentById('${shipment.shipmentId}')">
                            <i class="fas fa-map-marker-alt"></i>
                        </button>
                    </td>
                </tr>
            `;
            }));
            tbody.innerHTML = rows.join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">No shipments found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading shipments:', error);
    }
}

// Load shipment history
async function loadShipmentHistory() {
    try {
        const response = await api.get('/customer/shipments');
        const tbody = document.getElementById('historyBody');

        if (response.success && response.data.length > 0) {
            const sorted = sortByLatest(response.data);
            tbody.innerHTML = sorted.map(shipment => `
                <tr>
                    <td>${shipment.shipmentId}</td>
                    <td>${shipment.containerNumber}</td>
                    <td>${shipment.originPort} → ${shipment.destinationPort}</td>
                    <td>${new Date(shipment.createdAt).toLocaleDateString()}</td>
                    <td><span class="badge badge-${getStatusClass(getCustomerShipmentStatusLabel(shipment))}">${formatShipmentStatusLabel(getCustomerShipmentStatusLabel(shipment))}</span></td>
                    <td>
                        <span class="badge ${shipment.paymentConfirmed ? 'badge-success' : 'badge-warning'}">
                            ${shipment.paymentConfirmed ? 'Paid' : 'Pending'}
                        </span>
                    </td>
                    <td>${shipment.shipper || '-'}</td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">No shipment history found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading history:', error);
    }
}

// Load pending payments
async function loadPendingPayments() {
    try {
        const response = await api.get('/customer/shipments');
        const tbody = document.getElementById('paymentStatusBody');
        if (!tbody) return;

        if (!response.success || !Array.isArray(response.data) || response.data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">No shipments found</td></tr>';
            renderPaymentStatusBadge(PAYMENT_STATUS.PENDING, 'No shipments available for payment.');
            return;
        }

        const shipments = sortByLatest(response.data);
        const statusRows = await Promise.all(
            shipments.map(async (shipment) => {
                const status = shipment.paymentConfirmed
                    ? PAYMENT_STATUS.PAID
                    : await getPaymentStatusForShipment(shipment.shipmentId);
                return { shipment, status };
            })
        );

        tbody.innerHTML = statusRows.map(({ shipment, status }) => `
            <tr>
                <td>${shipment.shipmentId}</td>
                <td>${shipment.containerNumber}</td>
                <td>KES ${(shipment.cost || 0).toLocaleString()}</td>
                <td><span class="badge badge-${getPaymentStatusClass(status)}">${status}</span></td>
                <td>
                    <button class="btn btn-small btn-primary" onclick="selectPaymentRow('${shipment.shipmentId}', '${shipment.containerNumber}', ${Number(shipment.cost || 0)}, '${status}')">
                        Select
                    </button>
                </td>
            </tr>
        `).join('');

        const selectedRow = selectedPaymentShipmentId
            ? statusRows.find((row) => row.shipment.shipmentId === selectedPaymentShipmentId)
            : null;
        if (selectedRow) {
            selectPaymentRow(
                selectedRow.shipment.shipmentId,
                selectedRow.shipment.containerNumber,
                Number(selectedRow.shipment.cost || 0),
                selectedRow.status,
                false
            );
            return;
        }

        const firstOpenPayment = statusRows.find((row) => row.status === PAYMENT_STATUS.PENDING);
        if (firstOpenPayment) {
            selectPaymentRow(
                firstOpenPayment.shipment.shipmentId,
                firstOpenPayment.shipment.containerNumber,
                Number(firstOpenPayment.shipment.cost || 0),
                firstOpenPayment.status,
                false
            );
        }
    } catch (error) {
        console.error('Error loading payments:', error);
    }
}

function getPaymentStatusClass(status) {
    if (status === PAYMENT_STATUS.PAID) return 'success';
    if (status === PAYMENT_STATUS.FAILED) return 'danger';
    return 'warning';
}

function normalizePaymentStatus(rawStatus) {
    const value = String(rawStatus || '').toUpperCase();
    if (value === 'COMPLETED' || value === 'PAID') return PAYMENT_STATUS.PAID;
    if (value === 'FAILED') return PAYMENT_STATUS.FAILED;
    return PAYMENT_STATUS.PENDING;
}

function renderPaymentStatusBadge(status, detail = '', clearDetailAfterMs = 0) {
    const badge = document.getElementById('paymentStatusBadge');
    const detailEl = document.getElementById('paymentStatusDetail');
    if (!badge || !detailEl) return;

    const resolvedDetail = detail || (
        status === PAYMENT_STATUS.PAID
            ? 'Payment successfully completed.'
            : status === PAYMENT_STATUS.FAILED
                ? 'Payment failed. Please retry.'
                : 'Payment is pending.'
    );

    badge.textContent = status;
    badge.className = `status-badge ${getPaymentStatusClass(status)}`;
    detailEl.textContent = resolvedDetail;

    if (clearDetailAfterMs > 0) {
        setTimeout(() => {
            if (detailEl.textContent === resolvedDetail) {
                detailEl.textContent = '';
            }
        }, clearDetailAfterMs);
    }
}

async function getPaymentStatusForShipment(shipmentId) {
    try {
        const response = await api.get(`/payments/shipment/${shipmentId}`);
        if (response?.success === false) {
            return PAYMENT_STATUS.FAILED;
        }
        if (!response?.data) {
            return PAYMENT_STATUS.PENDING;
        }
        return normalizePaymentStatus(response.data.status);
    } catch (error) {
        return PAYMENT_STATUS.PENDING;
    }
}

async function resolveShipmentForPayment(shipmentId, containerNumber) {
    const response = await api.get('/customer/shipments');
    if (!response?.success || !Array.isArray(response.data)) {
        return null;
    }

    const byId = response.data.find((s) => s.shipmentId === shipmentId);
    if (!byId) return null;

    if (!containerNumber) return byId;
    const matchesContainer = String(byId.containerNumber || '').trim().toLowerCase() === String(containerNumber || '').trim().toLowerCase();
    return matchesContainer ? byId : null;
}

function setPaymentFormFromShipment(shipment) {
    const shipmentInput = document.getElementById('paymentShipmentId');
    const containerInput = document.getElementById('paymentContainerNo');
    const amountInput = document.getElementById('paymentAmount');
    if (!shipmentInput || !containerInput || !amountInput || !shipment) return;

    shipmentInput.value = shipment.shipmentId || '';
    containerInput.value = shipment.containerNumber || '';
    amountInput.value = String(shipment.cost || 0);
}

function renderSelectedPaymentRow(shipment, status) {
    const tbody = document.getElementById('selectedPaymentBody');
    if (!tbody || !shipment) return;
    const normalizedStatus = status || PAYMENT_STATUS.PENDING;
    tbody.innerHTML = `
        <tr>
            <td>${shipment.shipmentId || '-'}</td>
            <td>${shipment.containerNumber || '-'}</td>
            <td>KES ${(shipment.cost || 0).toLocaleString()}</td>
            <td><span class="badge badge-${getPaymentStatusClass(normalizedStatus)}">${normalizedStatus}</span></td>
        </tr>
    `;
}

function updateSelectedPaymentStatus(status) {
    const shipmentId = document.getElementById('paymentShipmentId')?.value?.trim() || '';
    const containerNumber = document.getElementById('paymentContainerNo')?.value?.trim() || '';
    const amount = Number(document.getElementById('paymentAmount')?.value || 0);
    if (!shipmentId) {
        return;
    }
    renderSelectedPaymentRow({ shipmentId, containerNumber, cost: amount }, status);
}

function selectPaymentRow(shipmentId, containerNumber, amount, status = PAYMENT_STATUS.PENDING, notify = true) {
    const shipment = {
        shipmentId: shipmentId || '',
        containerNumber: containerNumber || '',
        cost: Number(amount || 0)
    };
    selectedPaymentShipmentId = shipment.shipmentId || null;
    setPaymentFormFromShipment(shipment);
    renderSelectedPaymentRow(shipment, status);
    renderPaymentStatusBadge(status);
    if (notify) {
        showToast('Shipment and amount loaded for payment.', 'success');
    }
}

async function prefillPaymentForm(shipmentId, containerNumber, notify = true) {
    const shipment = await resolveShipmentForPayment(shipmentId, containerNumber);
    if (!shipment) {
        if (notify) showToast('Shipment ID and container number do not match your records.', 'error');
        return;
    }

    setPaymentFormFromShipment(shipment);
    const status = await getPaymentStatusForShipment(shipment.shipmentId);
    renderSelectedPaymentRow(shipment, status);
    renderPaymentStatusBadge(status);
    if (notify) showToast('Shipment and amount loaded for payment.', 'success');
}

async function fetchAmountForPayment() {
    const shipmentId = document.getElementById('paymentShipmentId')?.value?.trim();
    const containerNo = document.getElementById('paymentContainerNo')?.value?.trim();
    if (!shipmentId || !containerNo) {
        showToast('Select shipment from Payment Status By Shipment first.', 'warning');
        return;
    }

    await prefillPaymentForm(shipmentId, containerNo, true);
}

// Setup distance calculator
function setupDistanceCalculator() {
    const originPortInput = document.getElementById('originPort');
    const destinationPortInput = document.getElementById('destinationPort');
    const distanceInput = document.getElementById('distance');
    if (!distanceInput) return;
    initBookingMap();

    distanceInput.addEventListener('input', updateEstimatedCostFromDistance);

    if (originPortInput && destinationPortInput) {
        originPortInput.addEventListener('change', updateDistanceFromSelectedPorts);
        destinationPortInput.addEventListener('change', updateDistanceFromSelectedPorts);
        destinationPortInput.addEventListener('input', updateDistanceFromSelectedPorts);
    }

    updateEstimatedCostFromDistance();
}

function initBookingMap() {
    const mapContainer = document.getElementById('bookingMap');
    if (!mapContainer || bookingMap) return;

    bookingMap = L.map('bookingMap').setView([-1.286389, 36.817223], 7);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(bookingMap);
    mapContainer.style.cursor = 'crosshair';

    bookingMap.on('click', async (event) => {
        try {
            await setDestinationFromMapPoint(event.latlng.lat, event.latlng.lng, false);
            showToast('Destination selected from map', 'success');
        } catch (error) {
            showToast('Failed to get destination from map point', 'warning');
        }
    });
}

function setDestinationPin(lat, lon) {
    if (!bookingMap) return;
    if (bookingSearchMarker) {
        bookingMap.removeLayer(bookingSearchMarker);
    }
    bookingSearchMarker = L.marker([lat, lon], { draggable: true }).addTo(bookingMap);
    bookingSearchMarker.on('dragend', async () => {
        const point = bookingSearchMarker.getLatLng();
        try {
            await setDestinationFromMapPoint(point.lat, point.lng, true);
        } catch (error) {
            showToast('Could not update destination from marker position', 'warning');
        }
    });
}

function refreshBookingMapDisplay() {
    initBookingMap();
    if (!bookingMap) return;
    setTimeout(() => {
        bookingMap.invalidateSize();
    }, 120);
}

async function geocodePlaceName(name) {
    const query = (name || '').trim();
    if (!query) {
        throw new Error('Location is required');
    }
    const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`);
    if (!response.ok) {
        throw new Error('Failed to geocode location');
    }
    const results = await response.json();
    if (!Array.isArray(results) || results.length === 0) {
        throw new Error('Location not found');
    }
    return {
        lat: Number(results[0].lat),
        lon: Number(results[0].lon),
        displayName: results[0].display_name || query
    };
}

async function reverseGeocodeCoords(lat, lon) {
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
    if (!response.ok) {
        throw new Error('Reverse geocoding failed');
    }
    const data = await response.json();
    const address = data?.address || {};
    const primary =
        address.city ||
        address.town ||
        address.village ||
        address.suburb ||
        address.county ||
        address.state ||
        data?.display_name;
    if (!primary) {
        throw new Error('No destination name found');
    }
    return primary;
}

async function setDestinationFromMapPoint(lat, lon, focusMap = true) {
    const destinationInput = document.getElementById('destinationPort');
    if (!destinationInput) {
        throw new Error('Destination input not found');
    }
    const destinationName = await reverseGeocodeCoords(lat, lon);
    destinationInput.value = destinationName;
    destinationInput.dispatchEvent(new Event('input'));
    destinationInput.dispatchEvent(new Event('change'));

    setDestinationPin(lat, lon);
    if (focusMap && bookingMap) {
        bookingMap.setView([lat, lon], Math.max(bookingMap.getZoom(), 11));
    }
}

async function searchBookingMapLocation() {
    initBookingMap();
    const searchInput = document.getElementById('bookingMapSearch');
    const query = (searchInput?.value || '').trim();
    if (!query) {
        showToast('Enter a location to search', 'warning');
        return;
    }

    try {
        const geo = await geocodePlaceName(`${query}, Kenya`);
        setDestinationPin(geo.lat, geo.lon);
        if (bookingMap) {
            bookingMap.setView([geo.lat, geo.lon], 12);
        }
        await setDestinationFromMapPoint(geo.lat, geo.lon, false);
        showToast('Location found and selected', 'success');
    } catch (error) {
        showToast('Location not found. Try another name.', 'warning');
    }
}

async function fetchRouteFromOsrm(origin, destination) {
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lon},${origin.lat};${destination.lon},${destination.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error('Failed to fetch route');
    }
    const data = await response.json();
    const route = data?.routes?.[0];
    if (!route || !route.geometry || !Array.isArray(route.geometry.coordinates)) {
        throw new Error('No route found');
    }
    const latLngs = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
    return {
        distanceKm: route.distance / 1000,
        latLngs
    };
}

function drawBookingRoute(origin, destination, routeLatLngs) {
    if (!bookingMap) return;

    if (bookingRouteLayer) bookingMap.removeLayer(bookingRouteLayer);
    if (bookingOriginMarker) bookingMap.removeLayer(bookingOriginMarker);
    if (bookingDestinationMarker) bookingMap.removeLayer(bookingDestinationMarker);

    bookingOriginMarker = L.marker([origin.lat, origin.lon]).addTo(bookingMap).bindPopup(`Origin: ${origin.displayName}`);
    bookingDestinationMarker = L.marker([destination.lat, destination.lon]).addTo(bookingMap).bindPopup(`Destination: ${destination.displayName}`);
    bookingRouteLayer = L.polyline(routeLatLngs, { color: '#2563eb', weight: 5 }).addTo(bookingMap);
    bookingMap.fitBounds(bookingRouteLayer.getBounds(), { padding: [20, 20] });
}

function updateEstimatedCostFromDistance() {
    const distanceInput = document.getElementById('distance');
    const costInput = document.getElementById('estimatedCost');
    if (!distanceInput || !costInput) return;

    const distance = parseFloat(distanceInput.value) || 0;
    const cost = distance * COST_PER_KM;
    costInput.value = `KES ${cost.toLocaleString()}`;
}

function getGoogleMapsApiKey() {
    const windowKey = (window.GOOGLE_MAPS_API_KEY || '').trim();
    return windowKey || '';
}

async function loadGoogleMapsApi() {
    if (window.google?.maps?.DistanceMatrixService) {
        return;
    }

    if (googleMapsLoadPromise) {
        return googleMapsLoadPromise;
    }

    const apiKey = getGoogleMapsApiKey();
    if (!apiKey) {
        throw new Error('Google Maps API key not configured');
    }

    googleMapsLoadPromise = new Promise((resolve, reject) => {
        const callbackName = `__googleMapsInit_${Date.now()}`;
        window[callbackName] = () => {
            delete window[callbackName];
            resolve();
        };

        const script = document.createElement('script');
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&callback=${callbackName}`;
        script.async = true;
        script.defer = true;
        script.onerror = () => {
            delete window[callbackName];
            reject(new Error('Failed to load Google Maps API'));
        };
        document.head.appendChild(script);
    });

    return googleMapsLoadPromise;
}

async function getDistanceInKmFromGoogle(originPort, destinationPort) {
    await loadGoogleMapsApi();

    return new Promise((resolve, reject) => {
        const service = new google.maps.DistanceMatrixService();
        service.getDistanceMatrix(
            {
                origins: [PORT_LOCATION_MAP[originPort] || originPort],
                destinations: [PORT_LOCATION_MAP[destinationPort] || destinationPort],
                travelMode: google.maps.TravelMode.DRIVING,
                unitSystem: google.maps.UnitSystem.METRIC
            },
            (response, status) => {
                if (status !== 'OK') {
                    reject(new Error(`Google Maps error: ${status}`));
                    return;
                }

                const element = response?.rows?.[0]?.elements?.[0];
                if (!element || element.status !== 'OK') {
                    reject(new Error('No route found for selected ports'));
                    return;
                }

                resolve(element.distance.value / 1000);
            }
        );
    });
}

async function updateDistanceFromSelectedPorts() {
    const originPortInput = document.getElementById('originPort');
    const destinationPortInput = document.getElementById('destinationPort');
    const distanceInput = document.getElementById('distance');
    if (!originPortInput || !destinationPortInput || !distanceInput) return;
    initBookingMap();

    const originPort = (originPortInput.value || '').trim();
    const destinationPort = (destinationPortInput.value || '').trim();

    if (!originPort || !destinationPort) {
        return;
    }

    if (originPort === destinationPort) {
        distanceInput.value = '0.00';
        updateEstimatedCostFromDistance();
        return;
    }

    const originalPlaceholder = distanceInput.placeholder;
    distanceInput.placeholder = 'Fetching from Google Maps...';
    const requestId = ++bookingRouteRequestId;

    try {
        const originText = PORT_LOCATION_MAP[originPort] || `${originPort}, Kenya`;
        const destinationText = PORT_LOCATION_MAP[destinationPort] || `${destinationPort}, Kenya`;
        const [originGeo, destinationGeo] = await Promise.all([
            geocodePlaceName(originText),
            geocodePlaceName(destinationText)
        ]);
        const route = await fetchRouteFromOsrm(originGeo, destinationGeo);
        if (requestId !== bookingRouteRequestId) {
            return;
        }
        drawBookingRoute(originGeo, destinationGeo, route.latLngs);
        const distanceKm = route.distanceKm;
        distanceInput.value = Number(distanceKm).toFixed(2);
        updateEstimatedCostFromDistance();
    } catch (error) {
        try {
            const distanceKm = await getDistanceInKmFromGoogle(originPort, destinationPort);
            if (requestId !== bookingRouteRequestId) {
                return;
            }
            distanceInput.value = Number(distanceKm).toFixed(2);
            updateEstimatedCostFromDistance();
        } catch (fallbackError) {
            if (!googleMapsConfigWarningShown) {
                showToast('Could not calculate route distance. Enter distance manually.', 'warning');
                googleMapsConfigWarningShown = true;
            }
            console.error('Distance lookup failed:', fallbackError);
        }
    } finally {
        if (requestId === bookingRouteRequestId) {
            distanceInput.placeholder = originalPlaceholder || 'Estimated distance';
        }
    }
}

// Book shipment
async function bookShipment(event) {
    event.preventDefault();

    const distance = parseFloat(document.getElementById('distance').value);
    const cost = distance * COST_PER_KM;

    const shipmentData = {
        containerNumber: document.getElementById('containerNumber').value,
        shipper: 'PortLink',
        originPort: document.getElementById('originPort').value,
        destinationPort: document.getElementById('destinationPort').value,
        distance: distance,
        cost: cost,
        specialInstructions: document.getElementById('instructions').value
    };

    try {
        const response = await api.post('/customer/shipments', shipmentData);

        if (response.success) {
            showToast('Shipment booked successfully.', 'success');
            document.getElementById('bookingForm')?.reset();
            await loadDashboardStats();
            await loadRecentShipments();
            await loadShipmentHistory();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

// Process M-Pesa payment
async function processMpesaPayment(event) {
    event.preventDefault();
    const shipmentId = document.getElementById('paymentShipmentId')?.value?.trim();
    const containerNo = document.getElementById('paymentContainerNo')?.value?.trim();
    const phoneInput = document.getElementById('phoneNumber')?.value?.trim() || '';

    if (!shipmentId || !containerNo) {
        showToast('Select shipment from Payment Status By Shipment first.', 'warning');
        return;
    }

    const shipment = await resolveShipmentForPayment(shipmentId, containerNo);
    if (!shipment) {
        showToast('Shipment ID and Container No do not match.', 'error');
        return;
    }

    const amount = Number(shipment.cost || 0);
    document.getElementById('paymentAmount').value = String(amount);
    if (!amount || amount <= 0) {
        showToast('Amount is invalid. Use Fetch Amount first.', 'error');
        return;
    }

    const normalizedPhone = phoneInput.startsWith('254') ? phoneInput : `254${phoneInput.replace(/^0+/, '')}`;
    if (!/^254\d{9}$/.test(normalizedPhone)) {
        showToast('Phone number must be in format 2547XXXXXXXX.', 'error');
        return;
    }

    const paymentData = {
        shipmentId: shipmentId,
        phoneNumber: normalizedPhone,
        amount: amount
    };

    try {
        renderPaymentStatusBadge(PAYMENT_STATUS.PENDING, 'Payment request sent. Waiting for M-Pesa confirmation...');
        const response = await api.post('/payments/initiate', paymentData);

        if (response.success) {
            showToast('STK Push sent to your phone. Please enter PIN to complete payment.', 'success', 2000);
            await pollPaymentStatus(shipmentId, 6, 5000);
            await loadPendingPayments();
            await loadDashboardStats();
            await loadRecentShipments();
            await loadShipmentHistory();
        } else {
            const message = response?.message || 'Payment failed. Please try again.';
            renderPaymentStatusBadge(PAYMENT_STATUS.FAILED, message);
            updateSelectedPaymentStatus(PAYMENT_STATUS.FAILED);
            showToast(message, 'error');
        }
    } catch (error) {
        renderPaymentStatusBadge(PAYMENT_STATUS.FAILED, error.message || 'Payment initiation failed.');
        updateSelectedPaymentStatus(PAYMENT_STATUS.FAILED);
        showToast(error.message, 'error');
    }
}

// Check payment status
async function checkPaymentStatus(shipmentId) {
    try {
        if (!shipmentId) {
            showToast('Select shipment from Payment Status By Shipment first.', 'warning');
            return PAYMENT_STATUS.PENDING;
        }
        const status = await getPaymentStatusForShipment(shipmentId);
        renderPaymentStatusBadge(
            status,
            '',
            status === PAYMENT_STATUS.PAID ? 2000 : 0
        );
        updateSelectedPaymentStatus(status);
        if (status === PAYMENT_STATUS.PAID) {
            showToast('Payment completed successfully!', 'success');
        } else if (status === PAYMENT_STATUS.FAILED) {
            showToast('Payment failed. Please try again.', 'error');
        }
        return status;
    } catch (error) {
        console.error('Error checking payment:', error);
        return PAYMENT_STATUS.PENDING;
    }
}

async function pollPaymentStatus(shipmentId, attempts = 6, delayMs = 5000) {
    for (let i = 0; i < attempts; i++) {
        const status = await checkPaymentStatus(shipmentId);
        if (status === PAYMENT_STATUS.PAID || status === PAYMENT_STATUS.FAILED) {
            return status;
        }
        await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    renderPaymentStatusBadge(PAYMENT_STATUS.PENDING, 'Still pending. Use Check Status to refresh.');
    return PAYMENT_STATUS.PENDING;
}

// Track shipment
async function trackShipment() {
    const shipmentId = document.getElementById('trackShipmentId').value;

    if (!shipmentId) {
        showToast('Please enter a shipment ID', 'warning');
        return;
    }

    await trackShipmentById(shipmentId);
}

// Track shipment by ID
async function trackShipmentById(shipmentId) {
    try {
        resetTrackingMap();
        const response = await api.get(`/customer/shipments/${shipmentId}/track`);

        if (response.success) {
            const shipmentStatus = getCustomerShipmentStatusLabel(response.data);
            if (shipmentStatus === 'DELIVERED' || response.data?.status === 'DELIVERED') {
                document.getElementById('trackingResult').style.display = 'none';
                showToast('Delivered shipments cannot be tracked.', 'warning');
                teardownTrackingSubscription();
                return;
            }
            if (shipmentStatus === 'IN_TRANSIT') {
                await subscribeToTracking(response.data?.shipmentId || shipmentId);
            } else {
                teardownTrackingSubscription();
                setTrackingLiveStatus('idle', 'Live updates available in transit');
            }
            const trackInput = document.getElementById('trackShipmentId');
            if (trackInput) {
                trackInput.value = shipmentId;
            }
            if (getSectionFromPath() !== 'track') {
                setSectionInUrl('track', { shipmentId: shipmentId });
                showSection('track');
                loadSectionData('track');
                return;
            }
            displayTrackingInfo(response.data);
            showSection('track');
        }
    } catch (error) {
        showToast('Shipment not found', 'error');
    }
}

// Display tracking information
function displayTrackingInfo(shipment) {
    document.getElementById('trackingResult').style.display = 'block';
    const shipmentStatus = getCustomerShipmentStatusLabel(shipment);
    document.getElementById('trackShipmentIdDisplay').textContent = shipment.shipmentId;
    document.getElementById('trackContainer').textContent = shipment.containerNumber;
    document.getElementById('trackStatus').textContent = formatShipmentStatusLabel(shipmentStatus);
    document.getElementById('trackStatus').className = `status-badge ${getTrackingStatusClass(shipmentStatus)}`;
    document.getElementById('trackDriverName').textContent = shipment.driverName || 'Not assigned';
    document.getElementById('trackDriverPhone').textContent = shipment.driverPhoneNumber || 'Not assigned';
    document.getElementById('trackTruckPlate').textContent = shipment.truckPlateNumber || 'Not assigned';
    document.getElementById('trackOrigin').textContent = shipment.originPort;
    document.getElementById('trackDestination').textContent = shipment.destinationPort;
    document.getElementById('trackETA').textContent = shipment.estimatedArrival
        ? new Date(shipment.estimatedArrival).toLocaleString()
        : 'Not available';

    updateProgressTracker(shipmentStatus);

    if (shipmentStatus === 'IN_TRANSIT') {
        setTrackingLiveStatus('live');
    } else {
        setTrackingLiveStatus('idle', 'Live updates available in transit');
    }

    if (shipment.currentLocation) {
        updateTrackingMap(shipment.currentLocation);
    }
}

// Update progress tracker
function updateProgressTracker(status) {
    document.querySelectorAll('.progress-step').forEach(step => {
        step.classList.remove('completed', 'active');
    });

    document.querySelector('.progress-step').classList.add('completed');

    if (status === 'ASSIGNED' || status === 'IN_TRANSIT' || status === 'DELIVERED') {
        document.getElementById('progressAssigned').classList.add('completed');
    }

    if (status === 'IN_TRANSIT' || status === 'DELIVERED') {
        document.getElementById('progressTransit').classList.add('completed');
    }

    if (status === 'DELIVERED') {
        document.getElementById('progressDelivered').classList.add('completed');
    }

    if (status === 'ASSIGNED') {
        document.getElementById('progressAssigned').classList.add('active');
    } else if (status === 'IN_TRANSIT') {
        document.getElementById('progressTransit').classList.add('active');
    }
}

// Initialize or update map
function updateTrackingMap(location) {
    if (!location) return;
    const mapEl = document.getElementById('map');
    if (!mapEl) return;

    const lat = Number(location.latitude);
    const lon = Number(location.longitude);
    if (Number.isNaN(lat) || Number.isNaN(lon)) return;

    if (!trackingMap) {
        trackingMap = L.map('map').setView([lat, lon], 13);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors'
        }).addTo(trackingMap);
        trackingMarker = L.marker([lat, lon]).addTo(trackingMap).bindPopup('Current Location').openPopup();
    } else {
        trackingMap.setView([lat, lon], trackingMap.getZoom() || 13);
        if (trackingMarker) {
            trackingMarker.setLatLng([lat, lon]);
        } else {
            trackingMarker = L.marker([lat, lon]).addTo(trackingMap).bindPopup('Current Location');
        }
    }

    const infoEl = document.getElementById('locationInfo');
    if (infoEl) {
        infoEl.innerHTML = `
            <strong>Current Location:</strong> ${location.address || 'Unknown'}<br>
            <strong>Last Updated:</strong> ${new Date(location.timestamp).toLocaleString()}
        `;
    }
}

// View shipment details
async function viewShipmentDetails(shipmentId) {
    try {
        const response = await api.get(`/shipments/${shipmentId}`);
        if (!response?.success || !response?.data) {
            showToast('Shipment details not found', 'error');
            return;
        }

        const shipment = response.data;
        const shipmentStatus = getCustomerShipmentStatusLabel(shipment);

        document.getElementById('detailsShipmentId').textContent = shipment.shipmentId || '-';
        document.getElementById('detailsContainer').textContent = shipment.containerNumber || '-';
        document.getElementById('detailsShipper').textContent = shipment.shipper || '-';
        document.getElementById('detailsOrigin').textContent = shipment.originPort || '-';
        document.getElementById('detailsDestination').textContent = shipment.destinationPort || '-';
        document.getElementById('detailsDistance').textContent = shipment.distance ?? '-';
        document.getElementById('detailsCost').textContent = `KES ${(shipment.cost || 0).toLocaleString()}`;
        document.getElementById('detailsStatus').textContent = formatShipmentStatusLabel(shipmentStatus);
        document.getElementById('detailsPayment').textContent = shipment.paymentConfirmed ? 'Paid' : 'Pending';
        document.getElementById('detailsDriverName').textContent = shipment.driverName || 'Not assigned';
        document.getElementById('detailsDriverPhone').textContent = shipment.driverPhoneNumber || 'Not assigned';
        document.getElementById('detailsPlate').textContent = shipment.truckPlateNumber || 'Not assigned';
        document.getElementById('detailsBookedDate').textContent = shipment.createdAt
            ? new Date(shipment.createdAt).toLocaleString()
            : '-';
        document.getElementById('detailsEta').textContent = shipment.estimatedArrival
            ? new Date(shipment.estimatedArrival).toLocaleString()
            : 'Not available';

        openShipmentDetailsModal();
    } catch (error) {
        showToast(error.message || 'Failed to load shipment details', 'error');
    }
}

function openShipmentDetailsModal() {
    const modal = document.getElementById('shipmentDetailsModal');
    if (modal) {
        modal.classList.add('active');
    }
}

function closeShipmentDetailsModal() {
    const modal = document.getElementById('shipmentDetailsModal');
    if (modal) {
        modal.classList.remove('active');
    }
}

// Helper function
function getStatusClass(status) {
    const normalized = String(status || '').toUpperCase();
    switch(normalized) {
        case 'PENDING':
        case 'BOOKED':
        case 'AWAITING PAYMENT':
            return 'warning';
        case 'PAID':
        case 'ASSIGNED':
        case 'AWAITING SHIPMENT':
            return 'info';
        case 'IN_TRANSIT':
        case 'IN TRANSIT':
            return 'primary';
        case 'DELIVERED':
            return 'success';
        case 'FAILED':
            return 'danger';
        default: return 'secondary';
    }
}

function getDashboardPaymentLabel(paymentStatus) {
    if (paymentStatus === PAYMENT_STATUS.PAID) return 'PAID';
    if (paymentStatus === PAYMENT_STATUS.FAILED) return 'FAILED';
    return 'PENDING';
}

function getDashboardShipmentStage(shipment, paymentStatus) {
    const shipmentStatus = getCustomerShipmentStatusLabel(shipment);
    if (shipmentStatus === 'ASSIGNED') return 'ASSIGNED';
    if (shipmentStatus === 'IN_TRANSIT') return 'IN_TRANSIT';
    if (shipmentStatus === 'DELIVERED') return 'DELIVERED';
    return paymentStatus === PAYMENT_STATUS.PAID ? 'AWAITING SHIPMENT' : 'BOOKED';
}

function getCustomerShipmentStatusLabel(shipment) {
    const shipmentStatus = String(shipment?.status || '').toUpperCase();
    const hasAssignment = !!(shipment?.driverId || shipment?.truckId);

    if (shipmentStatus === 'DELIVERED') return 'DELIVERED';
    if (shipmentStatus === 'IN_TRANSIT') return 'IN_TRANSIT';
    if (hasAssignment) return 'ASSIGNED';
    if (shipmentStatus === 'PENDING' || !shipmentStatus) return 'BOOKED';
    return shipmentStatus;
}

function formatShipmentStatusLabel(status) {
    if (status === 'IN_TRANSIT') return 'IN TRANSIT';
    return status;
}

function getTrackingStatusClass(status) {
    if (status === 'DELIVERED') return 'delivered';
    if (status === 'IN_TRANSIT' || status === 'ASSIGNED') return 'in-transit';
    return 'pending';
}

// Logout
function logout() {
    api.logout();
    window.location.href = '/';
}

// Show toast
function showToast(message, type, durationMs = 3000) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
        const activeSection = getSectionFromPath();
        const skipAutoRefresh = activeSection === 'book' || activeSection === 'payments';
        if (!skipAutoRefresh && !window.__portlinkInterfaceRefreshScheduled) {
            window.__portlinkInterfaceRefreshScheduled = true;
            setTimeout(() => window.location.reload(), 500);
        }
    }, durationMs);
}
let profileAvatarBase64 = '';

function setupProfileModal(retryCount = 0) {
    const avatar = document.getElementById('customerAvatar');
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

    const avatarSelector = '#customerAvatar, .user-avatar.is-clickable';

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
    return nameInput && nameInput.value ? nameInput.value : api.getCurrentUser()?.fullName || 'U';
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
        applyAvatarToElement(document.getElementById('profileAvatarPreview'), profileAvatarBase64, user.fullName || 'U');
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
                const displayName = updated.fullName || 'Customer';
                document.getElementById('customerName').textContent = displayName;
                document.getElementById('welcomeCustomer').textContent = displayName;
                applyAvatarToElement(document.getElementById('customerAvatar'), updated.avatarBase64, displayName);
            }
            applyAvatarToElement(
                document.getElementById('profileAvatarPreview'),
                resolvedProfile.avatarBase64 ?? payload.avatarBase64,
                resolvedProfile.fullName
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
