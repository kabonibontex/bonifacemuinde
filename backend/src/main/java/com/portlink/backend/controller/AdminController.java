package com.portlink.backend.controller;

import com.portlink.backend.dto.AdminAssignedShipmentResponse;
import com.portlink.backend.dto.AdminCreateRequest;
import com.portlink.backend.dto.AdminCustomerResponse;
import com.portlink.backend.dto.AdminCustomerUpdateRequest;
import com.portlink.backend.dto.AdminDriverEarningsUpdateRequest;
import com.portlink.backend.dto.AdminDriverStatusRequest;
import com.portlink.backend.dto.AdminDriverUpdateRequest;
import com.portlink.backend.dto.AdminPasswordRequest;
import com.portlink.backend.dto.AdminReportShipmentResponse;
import com.portlink.backend.dto.AdminShipmentManagementResponse;
import com.portlink.backend.dto.AdminShipmentReassignRequest;
import com.portlink.backend.dto.AdminSummaryResponse;
import com.portlink.backend.dto.AdminTruckUpdateRequest;
import com.portlink.backend.dto.AdminUpdateRequest;
import com.portlink.backend.dto.ApiResponse;
import com.portlink.backend.dto.AssignmentRequest;
import com.portlink.backend.dto.ContactReplyRequest;
import com.portlink.backend.model.Admin;
import com.portlink.backend.model.ContactMessage;
import com.portlink.backend.model.Driver;
import com.portlink.backend.model.DriverStatus;
import com.portlink.backend.model.FailedEmailNotification;
import com.portlink.backend.model.Payment;
import com.portlink.backend.model.PaymentStatus;
import com.portlink.backend.model.Shipment;
import com.portlink.backend.model.ShipmentStatus;
import com.portlink.backend.model.Truck;
import com.portlink.backend.model.TruckStatus;
import com.portlink.backend.model.User;
import com.portlink.backend.model.UserRole;
import com.portlink.backend.repository.AdminRepository;
import com.portlink.backend.repository.ContactMessageRepository;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.PaymentRepository;
import com.portlink.backend.repository.ShipmentRepository;
import com.portlink.backend.repository.TruckRepository;
import com.portlink.backend.repository.UnlockCodeRepository;
import com.portlink.backend.repository.UserRepository;
import com.portlink.backend.service.AssignmentEmailService;
import com.portlink.backend.service.ContactEmailService;
import com.portlink.backend.service.ContactInboxSyncService;
import com.portlink.backend.service.FailedEmailNotificationService;
import com.portlink.backend.service.ShipmentService;
import com.portlink.backend.util.TimeUtil;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class AdminController {
    
    private final DriverRepository driverRepository;
    private final TruckRepository truckRepository;
    private final ShipmentService shipmentService;
    private final PaymentRepository paymentRepository;
    private final UnlockCodeRepository unlockCodeRepository;
    private final ShipmentRepository shipmentRepository;
    private final ContactMessageRepository contactMessageRepository;
    private final UserRepository userRepository;
    private final AdminRepository adminRepository;
    private final PasswordEncoder passwordEncoder;
    private final ContactEmailService contactEmailService;
    private final ContactInboxSyncService contactInboxSyncService;
    private final AssignmentEmailService assignmentEmailService;
    private final FailedEmailNotificationService failedEmailNotificationService;
    private static final double DRIVER_DAILY_ALLOWANCE = 1000.0;
    
    @PostMapping("/drivers")
    public ResponseEntity<?> addDriver(@RequestBody Driver driver) {
        if (driver.getUsername() == null || driver.getUsername().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Driver username is required"));
        }
        if (driver.getLicenseNumber() == null || driver.getLicenseNumber().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("License number is required"));
        }
        if (userRepository.existsByUsername(driver.getUsername())
                || driverRepository.existsByUsername(driver.getUsername())
                || adminRepository.existsByUsername(driver.getUsername())) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Username already exists"));
        }
        String email = normalizeEmail(driver.getEmail());
        if (email != null) {
            if (userRepository.existsByEmailIgnoreCase(email)
                    || driverRepository.existsByEmailIgnoreCase(email)
                    || adminRepository.existsByEmailIgnoreCase(email)) {
                return ResponseEntity.badRequest().body(ApiResponse.error("Email exists, add a new email."));
            }
        }

        driver.setDriverId("DRV-" + UUID.randomUUID().toString().substring(0, 8));
        driver.setPassword(passwordEncoder.encode(driver.getLicenseNumber()));
        driver.setEmail(email);
        driver.setStatus(DriverStatus.AVAILABLE);
        driver.setActive(true);
        driver.setTotalEarned(0);
        driver.setMonthlyPay(0);
        driver.setAllowance(0);
        driver.setCurrentPeriodTotalPay(0);
        driver.setCurrentPeriodAssignedDays(0);
        driver.setPaymentMonth(0);
        driver.setPaymentYear(0);
        driver.setEarningsUpdatedAt(TimeUtil.now());
        driver.setCreatedAt(TimeUtil.now());
        driverRepository.save(driver);
        return ResponseEntity.ok(ApiResponse.success("Driver added successfully", driver));
    }

    @GetMapping("/admins")
    public ResponseEntity<?> getAdmins(Authentication authentication) {
        Admin requester = authentication != null && authentication.getName() != null
                ? adminRepository.findByUsername(authentication.getName()).orElse(null)
                : null;
        boolean isMainAdmin = requester != null && isMainAdminUser(requester);

        List<AdminSummaryResponse> admins = adminRepository.findAll().stream()
                .sorted((a, b) -> {
                    LocalDateTime aTime = a.getUpdatedAt() != null ? a.getUpdatedAt() : a.getCreatedAt();
                    LocalDateTime bTime = b.getUpdatedAt() != null ? b.getUpdatedAt() : b.getCreatedAt();
                    if (aTime == null && bTime == null) return 0;
                    if (aTime == null) return 1;
                    if (bTime == null) return -1;
                    return bTime.compareTo(aTime);
                })
                .map(admin -> new AdminSummaryResponse(
                        admin.getUserId(),
                        admin.getCreatedByUserId(),
                        resolveCreatedByName(admin),
                        isMainAdmin ? admin.getUsername() : null,
                        admin.getFullName(),
                        admin.getEmail(),
                        admin.getPhoneNumber(),
                        admin.isActive(),
                        admin.getCreatedAt(),
                        admin.getUpdatedAt()
                ))
                .collect(Collectors.toList());

        return ResponseEntity.ok(ApiResponse.success("Admins retrieved", admins));
    }

    @PostMapping("/admins")
    public ResponseEntity<?> addAdmin(@RequestBody AdminCreateRequest request,
                                      Authentication authentication) {
        if (request == null || request.getAdminPassword() == null || request.getAdminPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }
        if (request.getUsername() == null || request.getUsername().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin username is required"));
        }
        if (request.getFullName() == null || request.getFullName().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin full name is required"));
        }
        if (request.getPassword() == null || request.getPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }

        Admin creator = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (creator == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Admin account not found"));
        }

        try {
            verifyAdminPasswordOrThrow(request.getAdminPassword().trim(), authentication);
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }

        if (!isMainAdminUser(creator)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.error("Only the main admin can manage admin accounts"));
        }

        String username = request.getUsername().trim();
        if (userRepository.findByUsername(username).isPresent()
                || driverRepository.findByUsername(username).isPresent()
                || adminRepository.findByUsername(username).isPresent()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Username already exists"));
        }

        String email = normalizeEmail(request.getEmail());
        if (email != null) {
            if (userRepository.existsByEmailIgnoreCase(email)
                    || driverRepository.existsByEmailIgnoreCase(email)
                    || adminRepository.existsByEmailIgnoreCase(email)) {
                return ResponseEntity.badRequest().body(ApiResponse.error("Email exists, add a new email."));
            }
        }

        Admin admin = new Admin();
        admin.setUserId("ADM-" + UUID.randomUUID().toString().substring(0, 8));
        admin.setUsername(username);
        admin.setPassword(passwordEncoder.encode(request.getPassword()));
        admin.setFullName(request.getFullName().trim());
        admin.setEmail(email);

        String phoneNumber = request.getPhoneNumber() == null ? "" : request.getPhoneNumber().trim();
        admin.setPhoneNumber(phoneNumber.isBlank() ? null : phoneNumber);
        admin.setActive(request.getActive() == null || request.getActive());
        admin.setCreatedAt(TimeUtil.now());
        admin.setUpdatedAt(TimeUtil.now());
        admin.setCreatedByUserId(creator.getUserId());
        adminRepository.save(admin);

        AdminSummaryResponse response = new AdminSummaryResponse(
                admin.getUserId(),
                admin.getCreatedByUserId(),
                resolveCreatedByName(admin),
                admin.getUsername(),
                admin.getFullName(),
                admin.getEmail(),
                admin.getPhoneNumber(),
                admin.isActive(),
                admin.getCreatedAt(),
                admin.getUpdatedAt()
        );
        return ResponseEntity.ok(ApiResponse.success("Admin created successfully", response));
    }

    @PutMapping("/admins/{adminId}")
    public ResponseEntity<?> updateAdmin(@PathVariable String adminId,
                                         @RequestBody AdminUpdateRequest request,
                                         Authentication authentication) {
        if (request == null || request.getAdminPassword() == null || request.getAdminPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }

        try {
            verifyAdminPasswordOrThrow(request.getAdminPassword().trim(), authentication);
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }

        Admin requester = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (requester == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Admin account not found"));
        }
        if (!isMainAdminUser(requester)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.error("Only the main admin can manage admin accounts"));
        }

        Admin target = adminRepository.findByUserId(adminId).orElse(null);
        if (target == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Admin not found"));
        }

        if (request.getActive() != null && request.getActive() != target.isActive() && isMainAdminUser(target)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.error("Main admin cannot change activation status"));
        }

        if (request.getFullName() != null && !request.getFullName().isBlank()) {
            target.setFullName(request.getFullName().trim());
        }

        if (request.getEmail() != null) {
            String email = normalizeEmail(request.getEmail());
            if (email != null) {
                Admin conflictingAdmin = adminRepository.findByEmailIgnoreCase(email).orElse(null);
                User conflictingCustomer = userRepository.findByEmailIgnoreCase(email).orElse(null);
                Driver conflictingDriver = driverRepository.findByEmailIgnoreCase(email).orElse(null);
                if ((conflictingAdmin != null && !Objects.equals(conflictingAdmin.getId(), target.getId()))
                        || conflictingCustomer != null
                        || conflictingDriver != null) {
                    return ResponseEntity.badRequest().body(ApiResponse.error("Email exists, add a new email."));
                }
                target.setEmail(email);
            } else {
                target.setEmail(null);
            }
        }

        if (request.getPhoneNumber() != null) {
            String phoneNumber = request.getPhoneNumber().trim();
            target.setPhoneNumber(phoneNumber.isBlank() ? null : phoneNumber);
        }

        if (request.getActive() != null) {
            target.setActive(request.getActive());
        }

        if (request.getPassword() != null && !request.getPassword().isBlank()) {
            target.setPassword(passwordEncoder.encode(request.getPassword()));
        }

        target.setUpdatedAt(TimeUtil.now());
        adminRepository.save(target);

        AdminSummaryResponse response = new AdminSummaryResponse(
                target.getUserId(),
                target.getCreatedByUserId(),
                resolveCreatedByName(target),
                target.getUsername(),
                target.getFullName(),
                target.getEmail(),
                target.getPhoneNumber(),
                target.isActive(),
                target.getCreatedAt(),
                target.getUpdatedAt()
        );

        return ResponseEntity.ok(ApiResponse.success("Admin updated successfully", response));
    }

    @DeleteMapping("/admins/{adminId}")
    public ResponseEntity<?> deleteAdmin(@PathVariable String adminId,
                                         @RequestBody AdminPasswordRequest passwordRequest,
                                         Authentication authentication) {
        if (passwordRequest == null || passwordRequest.getPassword() == null || passwordRequest.getPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }

        try {
            verifyAdminPasswordOrThrow(passwordRequest.getPassword().trim(), authentication);
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }

        Admin requester = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (requester == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Admin account not found"));
        }
        if (!isMainAdminUser(requester)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.error("Only the main admin can manage admin accounts"));
        }

        Admin target = adminRepository.findByUserId(adminId).orElse(null);
        if (target == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Admin not found"));
        }
        if (isMainAdminUser(target)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.error("Main admin cannot delete their own account"));
        }

        adminRepository.delete(target);
        return ResponseEntity.ok(ApiResponse.success("Admin deleted successfully", null));
    }

    private boolean isMainAdminUser(Admin admin) {
        return admin != null
                && admin.getUsername() != null
                && admin.getUsername().equalsIgnoreCase("bonny");
    }

    private String normalizeEmail(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.isBlank()) {
            return null;
        }
        return trimmed.toLowerCase();
    }

    private String resolveCreatedByName(Admin admin) {
        if (admin == null) {
            return "System";
        }
        String createdByUserId = admin.getCreatedByUserId();
        if (createdByUserId == null || createdByUserId.isBlank()) {
            return "System";
        }
        Admin creator = adminRepository.findByUserId(createdByUserId).orElse(null);
        if (creator == null) {
            return "System";
        }
        if (creator.getFullName() != null && !creator.getFullName().isBlank()) {
            return creator.getFullName();
        }
        return creator.getUsername() != null && !creator.getUsername().isBlank()
                ? creator.getUsername()
                : "System";
    }

    @DeleteMapping("/drivers/{driverId}")
    public ResponseEntity<?> deleteDriver(@PathVariable String driverId,
                                          @RequestBody AdminPasswordRequest passwordRequest,
                                          Authentication authentication) {
        if (passwordRequest == null || passwordRequest.getPassword() == null || passwordRequest.getPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unauthorized"));
        }

        Admin adminUser = adminRepository.findByUsername(authentication.getName())
                .orElse(null);
        if (adminUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Admin account not found"));
        }
        if (!passwordEncoder.matches(passwordRequest.getPassword(), adminUser.getPassword())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error("Invalid admin password"));
        }

        Driver driver = driverRepository.findByDriverId(driverId).orElse(null);
        if (driver == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Driver not found"));
        }
        if (hasActiveShipmentForDriver(driverId)
                || (driver.getAssignedTruckId() != null && !driver.getAssignedTruckId().isBlank())
                || driver.getStatus() == DriverStatus.ON_TRIP) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Cannot delete a driver assigned to a shipment"));
        }

        driverRepository.delete(driver);
        return ResponseEntity.ok(ApiResponse.success("Driver deleted successfully", null));
    }

    @PostMapping("/verify-password")
    public ResponseEntity<?> verifyAdminPassword(@RequestBody AdminPasswordRequest passwordRequest,
                                                 Authentication authentication) {
        if (passwordRequest == null || passwordRequest.getPassword() == null || passwordRequest.getPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unauthorized"));
        }

        Admin adminUser = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (adminUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Admin account not found"));
        }
        if (!passwordEncoder.matches(passwordRequest.getPassword(), adminUser.getPassword())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error("Invalid admin password"));
        }

        return ResponseEntity.ok(ApiResponse.success("Password verified", null));
    }

    @PutMapping("/drivers/{driverId}")
    public ResponseEntity<?> updateDriver(@PathVariable String driverId,
                                          @RequestBody AdminDriverUpdateRequest request,
                                          Authentication authentication) {
        if (request == null || request.getAdminPassword() == null || request.getAdminPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }
        if (request.getUsername() == null || request.getUsername().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Driver username is required"));
        }
        if (request.getLicenseNumber() == null || request.getLicenseNumber().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("License number is required"));
        }
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unauthorized"));
        }

        Admin adminUser = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (adminUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Admin account not found"));
        }
        if (!passwordEncoder.matches(request.getAdminPassword(), adminUser.getPassword())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error("Invalid admin password"));
        }

        Driver driver = driverRepository.findByDriverId(driverId).orElse(null);
        if (driver == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Driver not found"));
        }

        User conflictingCustomer = userRepository.findByUsername(request.getUsername()).orElse(null);
        Admin conflictingAdmin = adminRepository.findByUsername(request.getUsername()).orElse(null);
        Driver conflictingDriver = driverRepository.findByUsername(request.getUsername()).orElse(null);
        boolean changingUsername = driver.getUsername() == null || !request.getUsername().equals(driver.getUsername());
        if (changingUsername && (conflictingCustomer != null || conflictingAdmin != null || conflictingDriver != null)) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Username already exists"));
        }

        driver.setUsername(request.getUsername());
        driver.setPassword(passwordEncoder.encode(request.getLicenseNumber()));
        driver.setName(request.getName());
        driver.setPhoneNumber(request.getPhoneNumber());
        driver.setLicenseNumber(request.getLicenseNumber());
        if (request.getEmail() != null) {
            String email = normalizeEmail(request.getEmail());
            if (email != null) {
                User emailCustomer = userRepository.findByEmailIgnoreCase(email).orElse(null);
                Admin emailAdmin = adminRepository.findByEmailIgnoreCase(email).orElse(null);
                Driver emailDriver = driverRepository.findByEmailIgnoreCase(email).orElse(null);
                if ((emailDriver != null && !Objects.equals(emailDriver.getId(), driver.getId()))
                        || emailCustomer != null
                        || emailAdmin != null) {
                    return ResponseEntity.badRequest().body(ApiResponse.error("Email exists, add a new email."));
                }
                driver.setEmail(email);
            } else {
                driver.setEmail(null);
            }
        }
        if (request.getActive() != null) {
            driver.setActive(request.getActive());
        }
        driverRepository.save(driver);

        return ResponseEntity.ok(ApiResponse.success("Driver info updated successfully", driver));
    }

    @PutMapping("/drivers/{driverId}/status")
    public ResponseEntity<?> updateDriverStatus(@PathVariable String driverId,
                                                @RequestBody AdminDriverStatusRequest request,
                                                Authentication authentication) {
        if (request == null || request.getAdminPassword() == null || request.getAdminPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }
        if (request.getStatus() == null || request.getStatus().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Driver status is required"));
        }
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unauthorized"));
        }

        Admin adminUser = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (adminUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Admin account not found"));
        }
        if (!passwordEncoder.matches(request.getAdminPassword(), adminUser.getPassword())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error("Invalid admin password"));
        }

        Driver driver = driverRepository.findByDriverId(driverId).orElse(null);
        if (driver == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Driver not found"));
        }

        DriverStatus requestedStatus;
        try {
            requestedStatus = DriverStatus.valueOf(request.getStatus().trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Invalid driver status"));
        }

        if (requestedStatus != DriverStatus.AVAILABLE && requestedStatus != DriverStatus.OFF_DUTY) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Unsupported driver status"));
        }

        if (driver.getStatus() == DriverStatus.ON_TRIP || hasActiveShipmentForDriver(driverId)) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Driver is currently assigned to a shipment"));
        }

        if (requestedStatus == DriverStatus.AVAILABLE
                && driver.getAssignedTruckId() != null
                && !driver.getAssignedTruckId().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Driver is currently assigned to a truck"));
        }

        driver.setStatus(requestedStatus);
        driverRepository.save(driver);
        return ResponseEntity.ok(ApiResponse.success("Driver status updated successfully", driver));
    }

    @GetMapping("/customers")
    public ResponseEntity<?> getAllCustomers() {
        List<AdminCustomerResponse> customers = userRepository.findAll().stream()
                .filter(user -> user.getRole() == UserRole.CUSTOMER)
                .map(user -> new AdminCustomerResponse(
                        user.getUserId(),
                        user.getUsername(),
                        user.getFullName(),
                        user.getEmail(),
                        user.getPhoneNumber(),
                        user.isActive(),
                        user.getCreatedAt(),
                        user.getUpdatedAt()
                ))
                .collect(Collectors.toList());
        return ResponseEntity.ok(ApiResponse.success("Customers retrieved", customers));
    }

    @PutMapping("/customers/{customerId}")
    public ResponseEntity<?> updateCustomer(@PathVariable String customerId,
                                            @RequestBody AdminCustomerUpdateRequest request,
                                            Authentication authentication) {
        if (request == null || request.getAdminPassword() == null || request.getAdminPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unauthorized"));
        }

        Admin adminUser = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (adminUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Admin account not found"));
        }
        if (!passwordEncoder.matches(request.getAdminPassword(), adminUser.getPassword())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error("Invalid admin password"));
        }

        User customer = userRepository.findByUserId(customerId).orElse(null);
        if (customer == null || customer.getRole() != UserRole.CUSTOMER) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Customer not found"));
        }

        if (request.getUsername() != null && !request.getUsername().isBlank()) {
            User conflictingCustomer = userRepository.findByUsername(request.getUsername()).orElse(null);
            Admin conflictingAdmin = adminRepository.findByUsername(request.getUsername()).orElse(null);
            Driver conflictingDriver = driverRepository.findByUsername(request.getUsername()).orElse(null);
            boolean conflictWithDifferentCustomer = conflictingCustomer != null && !customer.getId().equals(conflictingCustomer.getId());
            if (conflictWithDifferentCustomer || conflictingAdmin != null || conflictingDriver != null) {
                return ResponseEntity.badRequest().body(ApiResponse.error("Username already exists"));
            }
            customer.setUsername(request.getUsername());
        }
        if (request.getFullName() != null && !request.getFullName().isBlank()) {
            customer.setFullName(request.getFullName());
        }
        if (request.getEmail() != null) {
            String email = normalizeEmail(request.getEmail());
            if (email != null) {
                User conflictingCustomer = userRepository.findByEmailIgnoreCase(email).orElse(null);
                Admin conflictingAdmin = adminRepository.findByEmailIgnoreCase(email).orElse(null);
                Driver conflictingDriver = driverRepository.findByEmailIgnoreCase(email).orElse(null);
                boolean conflictWithDifferentCustomer = conflictingCustomer != null && !customer.getId().equals(conflictingCustomer.getId());
                if (conflictWithDifferentCustomer || conflictingAdmin != null || conflictingDriver != null) {
                    return ResponseEntity.badRequest().body(ApiResponse.error("Email exists, add a new email."));
                }
                customer.setEmail(email);
            } else {
                customer.setEmail(null);
            }
        }
        if (request.getPhoneNumber() != null && !request.getPhoneNumber().isBlank()) {
            customer.setPhoneNumber(request.getPhoneNumber());
        }
        if (request.getActive() != null) {
            customer.setActive(request.getActive());
        }
        customer.setUpdatedAt(TimeUtil.now());
        userRepository.save(customer);

        AdminCustomerResponse response = new AdminCustomerResponse(
                customer.getUserId(),
                customer.getUsername(),
                customer.getFullName(),
                customer.getEmail(),
                customer.getPhoneNumber(),
                customer.isActive(),
                customer.getCreatedAt(),
                customer.getUpdatedAt()
        );
        return ResponseEntity.ok(ApiResponse.success("Customer updated successfully", response));
    }

    @DeleteMapping("/customers/{customerId}")
    public ResponseEntity<?> deleteCustomer(@PathVariable String customerId,
                                            @RequestBody AdminPasswordRequest passwordRequest,
                                            Authentication authentication) {
        if (passwordRequest == null || passwordRequest.getPassword() == null || passwordRequest.getPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unauthorized"));
        }

        Admin adminUser = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (adminUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Admin account not found"));
        }
        if (!passwordEncoder.matches(passwordRequest.getPassword(), adminUser.getPassword())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error("Invalid admin password"));
        }

        User customer = userRepository.findByUserId(customerId).orElse(null);
        if (customer == null || customer.getRole() != UserRole.CUSTOMER) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Customer not found"));
        }

        userRepository.delete(customer);
        return ResponseEntity.ok(ApiResponse.success("Customer deleted successfully", null));
    }

    @GetMapping("/contact-messages")
    public ResponseEntity<?> getContactMessages() {
        contactInboxSyncService.syncInboxEmails();
        List<ContactMessage> messages = contactMessageRepository.findAllByOrderByCreatedAtDesc();
        return ResponseEntity.ok(ApiResponse.success("Contact messages retrieved", messages));
    }

    @PostMapping("/contact-messages/sync-inbox")
    public ResponseEntity<?> syncContactInbox() {
        int imported = contactInboxSyncService.syncInboxEmails();
        Map<String, Object> data = new HashMap<>();
        data.put("imported", imported);
        return ResponseEntity.ok(ApiResponse.success("Inbox sync completed", data));
    }

    @PostMapping("/contact-messages/{messageId}/reply")
    public ResponseEntity<?> replyToContactMessage(@PathVariable String messageId,
                                                   @Valid @RequestBody ContactReplyRequest request,
                                                   Authentication authentication) {
        ContactMessage contactMessage = contactMessageRepository.findByMessageId(messageId);
        if (contactMessage == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Contact message not found"));
        }

        String adminName = resolveAssignedByAdminName(authentication);
        try {
            String subject = request.getSubject().trim();
            String replyBody = request.getMessage().trim();
            boolean sent = contactEmailService.sendContactReply(contactMessage, subject, replyBody, adminName);
            contactMessage.setReplySubject(subject);
            contactMessage.setReplyMessage(replyBody);
            contactMessage.setRepliedBy(adminName);
            if (sent) {
                contactMessage.setReplied(true);
                contactMessage.setRepliedAt(TimeUtil.now());
            } else {
                contactMessage.setReplied(false);
                contactMessage.setRepliedAt(null);
            }
            contactMessageRepository.save(contactMessage);

            if (sent) {
                return ResponseEntity.ok(ApiResponse.success("Reply sent successfully", contactMessage));
            }
            return ResponseEntity.ok(ApiResponse.success(
                    "Reply queued for resend. Check failed email notifications.",
                    contactMessage
            ));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(ApiResponse.error("Failed to send reply email. Verify mail configuration and try again."));
        }
    }

    @DeleteMapping("/contact-messages/{messageId}")
    public ResponseEntity<?> deleteContactMessage(@PathVariable String messageId) {
        ContactMessage contactMessage = contactMessageRepository.findByMessageId(messageId);
        if (contactMessage == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Contact message not found"));
        }

        boolean deletedFromInbox = true;
        if ("INBOX".equalsIgnoreCase(String.valueOf(contactMessage.getSource()))
                && contactMessage.getExternalMessageId() != null
                && !contactMessage.getExternalMessageId().isBlank()) {
            deletedFromInbox = contactInboxSyncService.deleteInboxEmailByExternalMessageId(contactMessage.getExternalMessageId());
        }

        contactMessageRepository.delete(contactMessage);
        if (!deletedFromInbox) {
            return ResponseEntity.ok(ApiResponse.success(
                    "Message removed from database. Inbox delete failed; it may reappear if still in mailbox.",
                    null
            ));
        }

        return ResponseEntity.ok(ApiResponse.success("Contact message deleted successfully", null));
    }

    @GetMapping("/email-notifications/failed")
    public ResponseEntity<?> getFailedEmailNotifications() {
        return ResponseEntity.ok(ApiResponse.success(
                "Failed email notifications retrieved",
                failedEmailNotificationService.getAllNotifications()
        ));
    }

    @PostMapping("/email-notifications/failed/{notificationId}/resend")
    public ResponseEntity<?> resendFailedEmailNotification(@PathVariable String notificationId) {
        try {
            FailedEmailNotification updated = failedEmailNotificationService.resendNotification(notificationId);
            return ResponseEntity.ok(ApiResponse.success("Email notification resend attempted", updated));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error(ex.getMessage()));
        }
    }

    @PostMapping("/email-notifications/failed/resend-pending")
    public ResponseEntity<?> resendAllPendingFailedEmailNotifications() {
        int sent = failedEmailNotificationService.resendPendingNotifications();
        Map<String, Object> data = new HashMap<>();
        data.put("sent", sent);
        return ResponseEntity.ok(ApiResponse.success("Pending failed email notifications resend attempted", data));
    }

    @DeleteMapping("/email-notifications/failed/{notificationId}")
    public ResponseEntity<?> deleteFailedEmailNotification(@PathVariable String notificationId) {
        try {
            failedEmailNotificationService.deleteNotification(notificationId);
            return ResponseEntity.ok(ApiResponse.success("Failed email notification deleted", null));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error(ex.getMessage()));
        }
    }
    
    @PutMapping("/drivers/{driverId}/assign")
    public ResponseEntity<?> assignDriverToTruck(@PathVariable String driverId,
                                                @RequestParam String truckId,
                                                @RequestParam String shipmentId,
                                                Authentication authentication) {
        try {
            Shipment shipment = assignDriverTruckToShipment(
                    shipmentId,
                    driverId,
                    truckId,
                    resolveAssignedByAdminName(authentication)
            );
            return ResponseEntity.ok(ApiResponse.success("Driver assigned successfully", shipment));
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }
    }
    
    @PostMapping("/trucks")
    public ResponseEntity<?> addTruck(@RequestBody Truck truck) {
        truck.setTruckId("TRK-" + UUID.randomUUID().toString().substring(0, 8));
        truck.setStatus(TruckStatus.AVAILABLE);
        truckRepository.save(truck);
        return ResponseEntity.ok(ApiResponse.success("Truck added successfully", truck));
    }

    @PutMapping("/trucks/{truckId}")
    public ResponseEntity<?> updateTruck(@PathVariable String truckId,
                                         @RequestBody AdminTruckUpdateRequest request,
                                         Authentication authentication) {
        if (request == null || request.getAdminPassword() == null || request.getAdminPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }
        if (request.getPlateNumber() == null || request.getPlateNumber().isBlank()
                || request.getCapacity() == null || request.getCapacity().isBlank()
                || request.getOwnerCompany() == null || request.getOwnerCompany().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("All truck fields are required"));
        }

        try {
            verifyAdminPasswordOrThrow(request.getAdminPassword(), authentication);

            Truck truck = truckRepository.findByTruckId(truckId).orElse(null);
            if (truck == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Truck not found"));
            }

            truck.setPlateNumber(request.getPlateNumber());
            truck.setCapacity(request.getCapacity());
            truck.setOwnerCompany(request.getOwnerCompany());
            truckRepository.save(truck);

            return ResponseEntity.ok(ApiResponse.success("Truck data updated successfully", truck));
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }
    }

    @DeleteMapping("/trucks/{truckId}")
    public ResponseEntity<?> deleteTruck(@PathVariable String truckId,
                                         @RequestBody AdminPasswordRequest request,
                                         Authentication authentication) {
        if (request == null || request.getPassword() == null || request.getPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }

        try {
            verifyAdminPasswordOrThrow(request.getPassword(), authentication);

            Truck truck = truckRepository.findByTruckId(truckId).orElse(null);
            if (truck == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Truck not found"));
            }

            boolean hasActiveShipment = hasActiveShipmentForTruck(truckId);
            boolean hasCurrentAssignment = (truck.getCurrentShipmentId() != null && !truck.getCurrentShipmentId().isBlank())
                    || (truck.getCurrentDriverId() != null && !truck.getCurrentDriverId().isBlank());
            if (hasActiveShipment || hasCurrentAssignment || truck.getStatus() == TruckStatus.ASSIGNED) {
                return ResponseEntity.badRequest().body(ApiResponse.error("Cannot delete an assigned truck"));
            }

            truckRepository.delete(truck);
            return ResponseEntity.ok(ApiResponse.success("Truck deleted successfully", null));
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }
    }
    
    @GetMapping("/drivers")
    public ResponseEntity<?> getAllDrivers() {
        List<Driver> drivers = driverRepository.findAll();
        for (Driver driver : drivers) {
            boolean activelyAssigned = hasActiveShipmentForDriver(driver.getDriverId())
                    || (driver.getAssignedTruckId() != null && !driver.getAssignedTruckId().isBlank());
            if (activelyAssigned && driver.getStatus() != DriverStatus.ON_TRIP) {
                driver.setStatus(DriverStatus.ON_TRIP);
                driverRepository.save(driver);
            } else if (!activelyAssigned && driver.getStatus() == DriverStatus.ON_TRIP) {
                driver.setStatus(DriverStatus.AVAILABLE);
                driver.setAssignedTruckId(null);
                driverRepository.save(driver);
            }
        }
        return ResponseEntity.ok(ApiResponse.success("Drivers retrieved", drivers));
    }

    @PutMapping("/drivers/total-earned")
    public ResponseEntity<?> updateDriverTotalEarnings(@RequestBody List<AdminDriverEarningsUpdateRequest> updates) {
        if (updates == null || updates.isEmpty()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("At least one earning update is required"));
        }

        List<Driver> saved = updates.stream()
                .filter(Objects::nonNull)
                .filter(update -> update.getDriverId() != null && !update.getDriverId().isBlank())
                .map(update -> {
                    Driver driver = driverRepository.findByDriverId(update.getDriverId()).orElse(null);
                    if (driver == null) {
                        return null;
                    }
                    driver.setTotalEarned(Math.max(0, update.getTotalEarned()));
                    driver.setMonthlyPay(Math.max(0, update.getMonthlyPay()));
                    driver.setAllowance(Math.max(0, update.getAllowance()));
                    driver.setCurrentPeriodTotalPay(Math.max(0, update.getTotalPay()));
                    driver.setCurrentPeriodAssignedDays(Math.max(0, update.getAssignedDays()));
                    driver.setPaymentMonth(Math.max(0, update.getPaymentMonth()));
                    driver.setPaymentYear(Math.max(0, update.getPaymentYear()));
                    driver.setEarningsUpdatedAt(TimeUtil.now());
                    return driverRepository.save(driver);
                })
                .filter(Objects::nonNull)
                .toList();

        return ResponseEntity.ok(ApiResponse.success("Driver total earnings updated", saved));
    }
    
    @GetMapping("/trucks")
    public ResponseEntity<?> getAllTrucks() {
        List<Truck> trucks = truckRepository.findAll();
        for (Truck truck : trucks) {
            boolean activelyAssigned = hasActiveShipmentForTruck(truck.getTruckId())
                    || (truck.getCurrentShipmentId() != null && !truck.getCurrentShipmentId().isBlank())
                    || (truck.getCurrentDriverId() != null && !truck.getCurrentDriverId().isBlank());
            if (activelyAssigned && truck.getStatus() != TruckStatus.ASSIGNED) {
                truck.setStatus(TruckStatus.ASSIGNED);
                truckRepository.save(truck);
            } else if (!activelyAssigned && truck.getStatus() == TruckStatus.ASSIGNED) {
                truck.setStatus(TruckStatus.AVAILABLE);
                truck.setCurrentShipmentId(null);
                truck.setCurrentDriverId(null);
                truckRepository.save(truck);
            }
        }
        return ResponseEntity.ok(ApiResponse.success("Trucks retrieved", trucks));
    }
    
    @GetMapping("/drivers/available")
    public ResponseEntity<?> getAvailableDrivers() {
        List<Driver> drivers = driverRepository.findAll().stream()
                .filter(d -> d.getActive() == null || d.getActive())
                .filter(d -> d.getStatus() == DriverStatus.AVAILABLE)
                .filter(d -> d.getAssignedTruckId() == null || d.getAssignedTruckId().isBlank())
                .filter(d -> !hasActiveShipmentForDriver(d.getDriverId()))
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Available drivers retrieved", drivers));
    }
    
    @GetMapping("/trucks/available")
    public ResponseEntity<?> getAvailableTrucks() {
        List<Truck> trucks = truckRepository.findAll().stream()
                .filter(t -> t.getStatus() == TruckStatus.AVAILABLE)
                .filter(t -> t.getCurrentShipmentId() == null || t.getCurrentShipmentId().isBlank())
                .filter(t -> t.getCurrentDriverId() == null || t.getCurrentDriverId().isBlank())
                .filter(t -> !hasActiveShipmentForTruck(t.getTruckId()))
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Available trucks retrieved", trucks));
    }
    
    @GetMapping("/shipments/recent")
    public ResponseEntity<?> getRecentShipments() {
        List<Shipment> shipments = shipmentRepository.findAll().stream()
                .sorted((a, b) -> b.getCreatedAt().compareTo(a.getCreatedAt()))
                .limit(10)
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Recent shipments retrieved", shipments));
    }
    
    @GetMapping("/shipments/pending")
    public ResponseEntity<?> getPendingShipments() {
        List<Shipment> shipments = shipmentRepository.findByStatus(ShipmentStatus.PENDING).stream()
                .filter(s -> s.getDriverId() == null || s.getDriverId().isBlank())
                .filter(s -> s.getTruckId() == null || s.getTruckId().isBlank())
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Pending shipments retrieved", shipments));
    }
    
    @GetMapping("/shipments/unpaid")
    public ResponseEntity<?> getUnpaidShipments() {
        List<Shipment> shipments = shipmentRepository.findByPaymentConfirmed(false);
        return ResponseEntity.ok(ApiResponse.success("Unpaid shipments retrieved", shipments));
    }

    @GetMapping("/shipments/not-delivered")
    public ResponseEntity<?> getNotDeliveredShipments() {
        List<Shipment> shipments = shipmentRepository.findAll().stream()
                .filter(s -> s.getStatus() != ShipmentStatus.DELIVERED)
                .sorted((a, b) -> {
                    if (a.getCreatedAt() == null && b.getCreatedAt() == null) return 0;
                    if (a.getCreatedAt() == null) return 1;
                    if (b.getCreatedAt() == null) return -1;
                    return b.getCreatedAt().compareTo(a.getCreatedAt());
                })
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Not delivered shipments retrieved", shipments));
    }

    @GetMapping("/shipments/management")
    public ResponseEntity<?> getShipmentManagement() {
        List<Shipment> shipments = shipmentRepository.findAll().stream()
                .sorted((a, b) -> {
                    if (a.getCreatedAt() == null && b.getCreatedAt() == null) return 0;
                    if (a.getCreatedAt() == null) return 1;
                    if (b.getCreatedAt() == null) return -1;
                    return b.getCreatedAt().compareTo(a.getCreatedAt());
                })
                .toList();

        List<AdminShipmentManagementResponse> rows = new ArrayList<>();
        for (Shipment shipment : shipments) {
            Driver driver = shipment.getDriverId() != null
                    ? driverRepository.findByDriverId(shipment.getDriverId()).orElse(null)
                    : null;
            Truck truck = shipment.getTruckId() != null
                    ? truckRepository.findByTruckId(shipment.getTruckId()).orElse(null)
                    : null;
            User customer = shipment.getCustomerId() != null
                    ? userRepository.findByUserId(shipment.getCustomerId()).orElse(null)
                    : null;

            boolean isAssigned = (shipment.getDriverId() != null && !shipment.getDriverId().isBlank())
                    || (shipment.getTruckId() != null && !shipment.getTruckId().isBlank());
            String assignmentStatus = isAssigned ? "Assigned" : "Not assigned";
            String shipmentStatus = shipment.getStatus() != null ? shipment.getStatus().name() : "PENDING";
            String customerName = customer != null
                    ? (customer.getFullName() != null && !customer.getFullName().isBlank()
                        ? customer.getFullName()
                        : (customer.getUsername() != null && !customer.getUsername().isBlank()
                            ? customer.getUsername()
                            : customer.getUserId()))
                    : "-";

            rows.add(new AdminShipmentManagementResponse(
                    shipment.getShipmentId(),
                    customerName,
                    truck != null ? truck.getPlateNumber() : "-",
                    driver != null ? driver.getName() : "-",
                    assignmentStatus,
                    shipment.getContainerNumber(),
                    shipmentStatus,
                    shipment.isPaymentConfirmed() ? "Paid" : "Pending",
                    shipment.getCreatedAt()
            ));
        }
        return ResponseEntity.ok(ApiResponse.success("Shipment management retrieved", rows));
    }

    @PutMapping("/shipments/{shipmentId}/reassign")
    public ResponseEntity<?> reassignShipment(@PathVariable String shipmentId,
                                              @RequestBody AdminShipmentReassignRequest request,
                                              Authentication authentication) {
        if (request == null || request.getAdminPassword() == null || request.getAdminPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }
        if (request.getDriverId() == null || request.getDriverId().isBlank()
                || request.getTruckId() == null || request.getTruckId().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Driver and truck are required"));
        }

        try {
            verifyAdminPasswordOrThrow(request.getAdminPassword(), authentication);
            Shipment shipment = shipmentRepository.findByShipmentId(shipmentId);
            if (shipment == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Shipment not found"));
            }

            releaseAssignment(shipment);

            Shipment reassigned = assignDriverTruckToShipment(
                    shipmentId,
                    request.getDriverId(),
                    request.getTruckId(),
                    resolveAssignedByAdminName(authentication)
            );
            return ResponseEntity.ok(ApiResponse.success("Shipment reassigned successfully", reassigned));
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }
    }

    @PostMapping("/shipments/{shipmentId}/unassign")
    public ResponseEntity<?> unassignShipment(@PathVariable String shipmentId,
                                              @RequestBody AdminPasswordRequest request,
                                              Authentication authentication) {
        if (request == null || request.getPassword() == null || request.getPassword().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Admin password is required"));
        }

        try {
            verifyAdminPasswordOrThrow(request.getPassword(), authentication);
            Shipment shipment = shipmentRepository.findByShipmentId(shipmentId);
            if (shipment == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error("Shipment not found"));
            }

            releaseAssignment(shipment);
            paymentRepository.deleteByShipmentId(shipmentId);
            unlockCodeRepository.deleteByShipmentId(shipmentId);
            shipmentRepository.delete(shipment);
            return ResponseEntity.ok(ApiResponse.success("Shipment deleted successfully", null));
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }
    }

    @GetMapping("/shipments/assigned")
    public ResponseEntity<?> getAssignedShipments() {
        List<Shipment> shipments = shipmentRepository.findAll().stream()
                .filter(s -> s.getDriverId() != null && !s.getDriverId().isBlank())
                .filter(s -> s.getStatus() == ShipmentStatus.PENDING
                        || s.getStatus() == ShipmentStatus.IN_TRANSIT
                        || s.getStatus() == ShipmentStatus.DELIVERED)
                .sorted((a, b) -> {
                    if (a.getUpdatedAt() == null && b.getUpdatedAt() == null) return 0;
                    if (a.getUpdatedAt() == null) return 1;
                    if (b.getUpdatedAt() == null) return -1;
                    return b.getUpdatedAt().compareTo(a.getUpdatedAt());
                })
                .toList();

        List<AdminAssignedShipmentResponse> rows = new ArrayList<>();
        for (Shipment shipment : shipments) {
            Driver driver = driverRepository.findByDriverId(shipment.getDriverId()).orElse(null);
            Truck truck = shipment.getTruckId() != null
                    ? truckRepository.findByTruckId(shipment.getTruckId()).orElse(null)
                    : null;
            rows.add(new AdminAssignedShipmentResponse(
                    driver != null ? driver.getName() : "-",
                    shipment.getDriverId() != null ? shipment.getDriverId() : "-",
                    driver != null ? driver.getPhoneNumber() : "-",
                    truck != null ? truck.getPlateNumber() : "-",
                    shipment.getShipmentId(),
                    shipment.getContainerNumber(),
                    shipment.getStatus() != null ? shipment.getStatus().name() : "PENDING",
                    shipment.getAssignedAt() != null
                            ? shipment.getAssignedAt()
                            : (shipment.getUpdatedAt() != null ? shipment.getUpdatedAt() : shipment.getCreatedAt())
            ));
        }

        return ResponseEntity.ok(ApiResponse.success("Assigned shipments retrieved", rows));
    }
    
    @PostMapping("/shipments/assign")
    public ResponseEntity<?> assignShipment(@RequestBody AssignmentRequest request,
                                            Authentication authentication) {
        try {
            Shipment shipment = assignDriverTruckToShipment(
                    request.getShipmentId(),
                    request.getDriverId(),
                    request.getTruckId(),
                    resolveAssignedByAdminName(authentication)
            );
            return ResponseEntity.ok(ApiResponse.success("Shipment assigned", shipment));
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }
    }
    
    @PostMapping("/shipments/{shipmentId}/confirm-payment")
    public ResponseEntity<?> confirmPayment(@PathVariable String shipmentId) {
        List<Payment> payments = paymentRepository.findByShipmentIdOrderByPaymentDateDesc(shipmentId);
        Payment payment = payments.stream()
                .filter(p -> p.getStatus() == PaymentStatus.COMPLETED)
                .findFirst()
                .orElse(payments.isEmpty() ? null : payments.get(0));
        if (payment == null || payment.getStatus() == null) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Payment not yet done"));
        }
        if (payment.getStatus() == PaymentStatus.FAILED || payment.getStatus() == PaymentStatus.PENDING) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Payment not yet done"));
        }

        boolean confirmed = shipmentService.confirmPayment(shipmentId, payment.getPaymentId());
        if (!confirmed) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Payment not yet done"));
        }

        Map<String, String> response = new HashMap<>();
        response.put("message", "Payment confirmed");
        response.put("status", "PAID");
        return ResponseEntity.ok(ApiResponse.success("Payment confirmed", response));
    }
    
    @PostMapping("/shipments/{shipmentId}/generate-code")
    public ResponseEntity<?> generateUnlockCode(@PathVariable String shipmentId,
                                               @RequestParam(required = false) String adminId,
                                               Authentication authentication) {
        String resolvedAdminName = resolveAssignedByAdminName(authentication);
        if (resolvedAdminName == null || resolvedAdminName.isBlank()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.error("Unable to resolve admin ID"));
        }
        try {
            shipmentService.generateUnlockCode(shipmentId, resolvedAdminName);
            return ResponseEntity.ok(ApiResponse.success("Unlock code generated", null));
        } catch (RuntimeException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }
    }
    
    @GetMapping("/reports/{type}")
    public ResponseEntity<?> generateReport(@PathVariable String type) {
        String normalized = type == null ? "" : type.trim().toLowerCase();
        LocalDateTime now = TimeUtil.now();
        LocalDateTime from;
        String label;

        switch (normalized) {
            case "daily":
                from = TimeUtil.today().atStartOfDay();
                label = "Daily";
                break;
            case "weekly":
                from = now.minusDays(7);
                label = "Weekly";
                break;
            case "monthly":
                from = now.minusDays(30);
                label = "Monthly";
                break;
            default:
                return ResponseEntity.badRequest().body(ApiResponse.error("Unknown report type"));
        }

        List<Shipment> scopedShipments = shipmentRepository.findByCreatedAtGreaterThanEqual(from);
        List<Payment> scopedCompletedPayments =
                paymentRepository.findByStatusAndPaymentDateGreaterThanEqual(PaymentStatus.COMPLETED, from);

        long pending = scopedShipments.stream()
                .filter(s -> s.getStatus() == ShipmentStatus.PENDING)
                .count();
        long assigned = scopedShipments.stream()
                .filter(s -> s.getStatus() == ShipmentStatus.PENDING)
                .filter(s -> s.getDriverId() != null && !s.getDriverId().isBlank())
                .count();
        long inTransit = scopedShipments.stream()
                .filter(s -> s.getStatus() == ShipmentStatus.IN_TRANSIT)
                .count();
        long completed = scopedShipments.stream()
                .filter(s -> s.getStatus() == ShipmentStatus.DELIVERED)
                .count();

        double totalRevenue = scopedCompletedPayments.stream()
                .mapToDouble(Payment::getAmount)
                .sum();

        List<AdminReportShipmentResponse> reportShipments = scopedShipments.stream()
                .map(shipment -> {
                    User customer = shipment.getCustomerId() != null
                            ? userRepository.findByUserId(shipment.getCustomerId()).orElse(null)
                            : null;
                    Driver driver = shipment.getDriverId() != null
                            ? driverRepository.findByDriverId(shipment.getDriverId()).orElse(null)
                            : null;
                    Truck truck = shipment.getTruckId() != null
                            ? truckRepository.findByTruckId(shipment.getTruckId()).orElse(null)
                            : null;

                    List<Payment> payments = paymentRepository.findByShipmentIdOrderByPaymentDateDesc(shipment.getShipmentId());
                    Payment payment = payments != null && !payments.isEmpty() ? payments.get(0) : null;

                    String customerName = customer != null
                            ? (customer.getFullName() != null && !customer.getFullName().isBlank()
                                ? customer.getFullName()
                                : (customer.getUsername() != null && !customer.getUsername().isBlank()
                                    ? customer.getUsername()
                                    : customer.getUserId()))
                            : "-";
                    String customerPhone = customer != null && customer.getPhoneNumber() != null && !customer.getPhoneNumber().isBlank()
                            ? customer.getPhoneNumber()
                            : "-";
                    String statusValue = shipment.getStatus() != null ? shipment.getStatus().name() : "PENDING";

                    String paymentStatus;
                    if (payment != null && payment.getStatus() != null) {
                        paymentStatus = payment.getStatus() == PaymentStatus.COMPLETED
                                ? "Paid"
                                : (payment.getStatus() == PaymentStatus.FAILED ? "Failed" : "Pending");
                    } else {
                        paymentStatus = shipment.isPaymentConfirmed() ? "Paid" : "Pending";
                    }

                    double amount = payment != null ? payment.getAmount() : shipment.getCost();

                    return new AdminReportShipmentResponse(
                            shipment.getShipmentId(),
                            customerName,
                            customerPhone,
                            shipment.getContainerNumber(),
                            shipment.getOriginPort(),
                            shipment.getDestinationPort(),
                            statusValue,
                            paymentStatus,
                            driver != null ? driver.getName() : "-",
                            truck != null ? truck.getPlateNumber() : "-",
                            amount,
                            shipment.getCreatedAt(),
                            shipment.getActualArrival()
                    );
                })
                .collect(Collectors.toList());

        Map<String, Object> report = new HashMap<>();
        report.put("reportType", label);
        report.put("from", from);
        report.put("to", now);
        report.put("totalShipments", scopedShipments.size());
        report.put("pending", pending);
        report.put("assigned", assigned);
        report.put("inTransit", inTransit);
        report.put("completed", completed);
        report.put("totalRevenue", totalRevenue);
        report.put("paymentCount", scopedCompletedPayments.size());
        report.put("shipments", reportShipments);

        return ResponseEntity.ok(ApiResponse.success(label + " report generated", report));
    }
    
    private void verifyAdminPasswordOrThrow(String password, Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            throw new IllegalStateException("Unauthorized");
        }
        Admin adminUser = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (adminUser == null) {
            throw new IllegalStateException("Admin account not found");
        }
        if (!passwordEncoder.matches(password, adminUser.getPassword())) {
            throw new IllegalStateException("Invalid admin password");
        }
    }

    private void releaseAssignment(Shipment shipment) {
        if (shipment.getDriverId() != null && !shipment.getDriverId().isBlank()) {
            driverRepository.findByDriverId(shipment.getDriverId()).ifPresent(driver -> {
                driver.setStatus(DriverStatus.AVAILABLE);
                driver.setAssignedTruckId(null);
                driverRepository.save(driver);
            });
        }

        if (shipment.getTruckId() != null && !shipment.getTruckId().isBlank()) {
            truckRepository.findByTruckId(shipment.getTruckId()).ifPresent(truck -> {
                truck.setStatus(TruckStatus.AVAILABLE);
                truck.setCurrentDriverId(null);
                truck.setCurrentShipmentId(null);
                truckRepository.save(truck);
            });
        }

        shipment.setDriverId(null);
        shipment.setTruckId(null);
        shipment.setStatus(ShipmentStatus.PENDING);
        shipment.setUpdatedAt(TimeUtil.now());
        shipmentRepository.save(shipment);
    }

    private Shipment assignDriverTruckToShipment(String shipmentId,
                                                 String driverId,
                                                 String truckId,
                                                 String assignedByAdminName) {
        Shipment shipment = shipmentRepository.findByShipmentId(shipmentId);
        if (shipment == null) {
            throw new IllegalStateException("Shipment not found");
        }
        if (shipment.getDriverId() != null && !shipment.getDriverId().isBlank()) {
            throw new IllegalStateException("Shipment already has an assigned driver");
        }
        if (shipment.getTruckId() != null && !shipment.getTruckId().isBlank()) {
            throw new IllegalStateException("Shipment already has an assigned truck");
        }

        Driver driver = driverRepository.findByDriverId(driverId).orElse(null);
        if (driver == null) {
            throw new IllegalStateException("Driver not found");
        }
        if (driver.getStatus() != DriverStatus.AVAILABLE
                || (driver.getAssignedTruckId() != null && !driver.getAssignedTruckId().isBlank())
                || hasActiveShipmentForDriver(driverId)) {
            throw new IllegalStateException("Driver is already assigned");
        }

        Truck truck = truckRepository.findByTruckId(truckId).orElse(null);
        if (truck == null) {
            throw new IllegalStateException("Truck not found");
        }
        if (truck.getStatus() != TruckStatus.AVAILABLE
                || (truck.getCurrentShipmentId() != null && !truck.getCurrentShipmentId().isBlank())
                || (truck.getCurrentDriverId() != null && !truck.getCurrentDriverId().isBlank())
                || hasActiveShipmentForTruck(truckId)) {
            throw new IllegalStateException("Truck is already assigned");
        }

        shipment.setDriverId(driverId);
        shipment.setTruckId(truckId);
        shipment.setAssignedByAdminName(
                assignedByAdminName == null || assignedByAdminName.isBlank()
                        ? "Unknown Admin"
                        : assignedByAdminName
        );
        shipment.setAssignedAt(TimeUtil.now());
        shipment.setUpdatedAt(TimeUtil.now());
        shipmentRepository.save(shipment);

        truck.setCurrentDriverId(driverId);
        truck.setCurrentShipmentId(shipmentId);
        truck.setStatus(TruckStatus.ASSIGNED);
        truckRepository.save(truck);

        driver.setStatus(DriverStatus.ON_TRIP);
        driver.setAssignedTruckId(truckId);
        refreshDriverAllowance(driver);
        driverRepository.save(driver);

        try {
            User customer = null;
            if (shipment.getCustomerId() != null && !shipment.getCustomerId().isBlank()) {
                customer = userRepository.findByUserId(shipment.getCustomerId()).orElse(null);
            }
            try {
                assignmentEmailService.sendDriverAssignmentEmail(driver, shipment, truck, customer);
            } catch (Exception ignored) {
                // Do not block assignment completion if driver email fails.
            }

            try {
                assignmentEmailService.sendCustomerAssignmentEmail(customer, shipment, truck, driver);
            } catch (Exception ignored) {
                // Do not block assignment completion if customer email fails.
            }
        } catch (Exception ignored) {
            // Do not block assignment completion if email fails.
        }

        return shipment;
    }

    private String resolveAssignedByAdminName(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            return "Unknown Admin";
        }
        Admin adminUser = adminRepository.findByUsername(authentication.getName()).orElse(null);
        if (adminUser == null) {
            return authentication.getName();
        }
        return (adminUser.getFullName() != null && !adminUser.getFullName().isBlank())
                ? adminUser.getFullName()
                : adminUser.getUsername();
    }

    private boolean hasActiveShipmentForDriver(String driverId) {
        if (driverId == null || driverId.isBlank()) {
            return false;
        }
        return shipmentRepository.findByDriverId(driverId).stream()
                .anyMatch(s -> s.getStatus() != ShipmentStatus.DELIVERED && s.getStatus() != ShipmentStatus.CANCELLED);
    }

    private boolean hasActiveShipmentForTruck(String truckId) {
        if (truckId == null || truckId.isBlank()) {
            return false;
        }
        return shipmentRepository.findByTruckId(truckId).stream()
                .anyMatch(s -> s.getStatus() != ShipmentStatus.DELIVERED && s.getStatus() != ShipmentStatus.CANCELLED);
    }

    private void refreshDriverAllowance(Driver driver) {
        if (driver == null || driver.getDriverId() == null || driver.getDriverId().isBlank()) {
            return;
        }

        LocalDate now = TimeUtil.today();
        int month = now.getMonthValue();
        int year = now.getYear();
        int assignedShipments = (int) shipmentRepository.findByDriverId(driver.getDriverId()).stream()
                .filter(s -> s.getAssignedAt() != null)
                .filter(s -> s.getAssignedAt().getYear() == year && s.getAssignedAt().getMonthValue() == month)
                .map(Shipment::getShipmentId)
                .distinct()
                .count();

        double allowance = assignedShipments * DRIVER_DAILY_ALLOWANCE;
        driver.setCurrentPeriodAssignedDays(assignedShipments);
        driver.setAllowance(allowance);
        driver.setCurrentPeriodTotalPay(Math.max(0, driver.getMonthlyPay()) + allowance);
        driver.setPaymentMonth(month);
        driver.setPaymentYear(year);
        driver.setEarningsUpdatedAt(TimeUtil.now());
    }
}


