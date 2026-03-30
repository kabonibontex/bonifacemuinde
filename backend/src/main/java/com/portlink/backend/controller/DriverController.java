package com.portlink.backend.controller;

import com.portlink.backend.dto.ApiResponse;
import com.portlink.backend.dto.DriverPaymentHistoryResponse;
import com.portlink.backend.dto.DriverCheckoutRequest;
import com.portlink.backend.model.Driver;
import com.portlink.backend.model.Payment;
import com.portlink.backend.model.Shipment;
import com.portlink.backend.model.ShipmentStatus;
import com.portlink.backend.model.UnlockCode;
import com.portlink.backend.model.User;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.PaymentRepository;
import com.portlink.backend.repository.ShipmentRepository;
import com.portlink.backend.repository.UnlockCodeRepository;
import com.portlink.backend.repository.UserRepository;
import com.portlink.backend.service.DriverCheckoutEmailService;
import com.portlink.backend.service.ShipmentService;
import com.portlink.backend.service.UnlockCodeService;
import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/driver")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class DriverController {
    private static final double DRIVER_EARNING_PER_SHIPMENT = 1000.0;
    
    private final ShipmentService shipmentService;
    private final ShipmentRepository shipmentRepository;
    private final DriverRepository driverRepository;
    private final UserRepository userRepository;
    private final PaymentRepository paymentRepository;
    private final UnlockCodeRepository unlockCodeRepository;
    private final UnlockCodeService unlockCodeService;
    private final DriverCheckoutEmailService driverCheckoutEmailService;
    private final PasswordEncoder passwordEncoder;
    
    @GetMapping("/shipments")
    public ResponseEntity<?> getMyShipments(@RequestParam String driverId) {
        List<Shipment> shipments = shipmentService.getDriverShipments(driverId);
        return ResponseEntity.ok(shipments);
    }

    @GetMapping("/shipments/delivered-recent")
    public ResponseEntity<?> getRecentDeliveredShipments(@RequestParam String driverId) {
        LocalDateTime cutoff = TimeUtil.now().minusMinutes(30);
        List<Shipment> shipments = shipmentService.getDriverShipments(driverId).stream()
                .filter(s -> s.getStatus() == ShipmentStatus.DELIVERED)
                .filter(s -> s.getUpdatedAt() != null && !s.getUpdatedAt().isBefore(cutoff))
                .sorted((a, b) -> b.getUpdatedAt().compareTo(a.getUpdatedAt()))
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Recent delivered shipments retrieved", shipments));
    }

    @GetMapping("/shipments/delivered-today")
    public ResponseEntity<?> getTodayDeliveredShipments(@RequestParam String driverId) {
        LocalDateTime startOfDay = TimeUtil.today().atStartOfDay();
        List<Shipment> shipments = shipmentService.getDriverShipments(driverId).stream()
                .filter(s -> s.getStatus() == ShipmentStatus.DELIVERED)
                .filter(s -> s.getUpdatedAt() != null && !s.getUpdatedAt().isBefore(startOfDay))
                .filter(s -> s.getCheckedOutAt() == null)
                .sorted((a, b) -> b.getUpdatedAt().compareTo(a.getUpdatedAt()))
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Today's delivered shipments retrieved", shipments));
    }
    
    @PostMapping("/shipments/{shipmentId}/checkout")
    public ResponseEntity<?> checkoutShipment(@PathVariable String shipmentId,
                                             @RequestParam String driverId,
                                             @RequestBody DriverCheckoutRequest request) {
        Shipment shipment = shipmentService.getShipmentDetails(shipmentId);
        if (shipment == null) {
            return ResponseEntity.notFound().build();
        }
        Driver driver = driverRepository.findByDriverId(driverId).orElse(null);
        if (driver == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Driver not found"
            ));
        }
        if (shipment.getStatus() != ShipmentStatus.DELIVERED) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Checkout is allowed only when shipment status is DELIVERED"
            ));
        }
        if (shipment.getCheckedOutAt() != null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Checkout already completed for this shipment"
            ));
        }
        if (request == null || request.getPassword() == null || request.getPassword().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Driver password is required to checkout"
            ));
        }
        if (!passwordEncoder.matches(request.getPassword(), driver.getPassword())) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Invalid driver password"
            ));
        }
        if (request.getComment() == null || request.getComment().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Driver comment is required to checkout"
            ));
        }
        LocalDateTime startOfDay = TimeUtil.today().atStartOfDay();
        if (shipment.getUpdatedAt() == null || shipment.getUpdatedAt().isBefore(startOfDay)) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Checkout is allowed only for shipments delivered today"
            ));
        }

        shipment.setCheckedOutAt(TimeUtil.now());
        shipment.setUpdatedAt(TimeUtil.now());
        shipment.setCheckoutComment(request.getComment().trim());
        shipment = shipmentRepository.save(shipment);

        try {
            User customer = null;
            if (shipment.getCustomerId() != null && !shipment.getCustomerId().isBlank()) {
                customer = userRepository.findByUserId(shipment.getCustomerId()).orElse(null);
            }
            Payment payment = paymentRepository.findByShipmentIdOrderByPaymentDateDesc(shipmentId).stream()
                    .findFirst()
                    .orElse(null);
            driverCheckoutEmailService.sendCheckoutNotifications(driver, customer, shipment, payment, request.getComment().trim());
        } catch (Exception ex) {
            // Do not block checkout if email fails, but keep a server-side hint for troubleshooting.
            System.err.println("Checkout email notification failed for shipment " + shipmentId + ": " + ex.getMessage());
        }

        return ResponseEntity.ok(shipment);
    }
    
    @PutMapping("/shipments/{shipmentId}/status")
    public ResponseEntity<?> updateShipmentStatus(@PathVariable String shipmentId,
                                                 @RequestParam ShipmentStatus status,
                                                 @RequestParam(required = false) String estimatedArrival) {
        Shipment shipment = shipmentService.getShipmentDetails(shipmentId);
        if (shipment == null) {
            return ResponseEntity.notFound().build();
        }
        if (status == ShipmentStatus.DELIVERED
                && (shipment.getStatus() != ShipmentStatus.IN_TRANSIT || !shipment.isPaymentConfirmed())) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Status can be updated to DELIVERED only when current status is IN_TRANSIT and payment is confirmed"
            ));
        }

        shipment = shipmentService.updateStatus(shipmentId, status);

        if (estimatedArrival != null && !estimatedArrival.isBlank()) {
            LocalDateTime parsedEta = parseEstimatedArrival(estimatedArrival);
            if (parsedEta == null) {
                return ResponseEntity.badRequest().body(Map.of(
                        "message", "Invalid ETA format. Use yyyy-MM-ddTHH:mm or ISO date-time"
                ));
            }
            shipment.setEstimatedArrival(parsedEta);
            shipment = shipmentRepository.save(shipment);
        }

        return ResponseEntity.ok(shipment);
    }

    @PutMapping("/shipments/{shipmentId}/eta")
    public ResponseEntity<?> updateShipmentEta(@PathVariable String shipmentId,
                                               @RequestParam String estimatedArrival) {
        Shipment shipment = shipmentService.getShipmentDetails(shipmentId);
        if (shipment == null) {
            return ResponseEntity.notFound().build();
        }

        LocalDateTime parsedEta = parseEstimatedArrival(estimatedArrival);
        if (parsedEta == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Invalid ETA format. Use yyyy-MM-dd HH:mm"
            ));
        }

        shipment.setEstimatedArrival(parsedEta);
        shipment = shipmentRepository.save(shipment);
        return ResponseEntity.ok(shipment);
    }

    @PutMapping("/shipments/{shipmentId}/eta/secure")
    public ResponseEntity<?> updateShipmentEtaSecure(@PathVariable String shipmentId,
                                                     @RequestParam String estimatedArrival,
                                                     @RequestParam String driverId,
                                                     @RequestParam String password) {
        Driver driver = driverRepository.findByDriverId(driverId).orElse(null);
        if (driver == null) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Driver not found"));
        }
        if (password == null || password.isBlank() || !passwordEncoder.matches(password, driver.getPassword())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error("Wrong password"));
        }

        Shipment shipment = shipmentService.getShipmentDetails(shipmentId);
        if (shipment == null) {
            return ResponseEntity.notFound().build();
        }

        boolean assignedToDriver = shipmentService.getDriverShipments(driverId).stream()
                .anyMatch(s -> s.getShipmentId() != null && s.getShipmentId().equals(shipmentId));
        if (!assignedToDriver) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.error("Shipment is not assigned to this driver"));
        }

        LocalDateTime parsedEta = parseEstimatedArrival(estimatedArrival);
        if (parsedEta == null) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Invalid ETA format. Use yyyy-MM-dd HH:mm"));
        }

        shipment.setEstimatedArrival(parsedEta);
        shipment = shipmentRepository.save(shipment);
        return ResponseEntity.ok(ApiResponse.success("ETA updated successfully", shipment));
    }
    
    @PostMapping("/shipments/{shipmentId}/request-code")
    public ResponseEntity<?> requestUnlockCode(@PathVariable String shipmentId,
                                              @RequestParam String driverId) {
        Shipment shipment = shipmentService.getShipmentDetails(shipmentId);
        if (shipment == null) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Shipment not found"));
        }
        if (shipment.getStatus() != ShipmentStatus.DELIVERED) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Unlock code can only be requested for delivered shipments"));
        }

        // Driver requests the unlock code that was already generated and stored.
        UnlockCode unlockCode = unlockCodeRepository.findByShipmentId(shipmentId).orElse(null);
        Map<String, String> response = new HashMap<>();
        if (unlockCode == null || unlockCode.getCode() == null || unlockCode.getCode().isBlank()) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Unlock Code is not found"));
        }
        response.put("unlockCode", unlockCode.getCode());
        return ResponseEntity.ok(response);
    }
    
    @PostMapping("/shipments/{shipmentId}/verify-code")
    public ResponseEntity<?> verifyUnlockCode(@PathVariable String shipmentId,
                                             @RequestParam String code) {
        boolean valid = unlockCodeService.verifyUnlockCode(shipmentId, code);
        
        Map<String, Object> response = new HashMap<>();
        response.put("valid", valid);
        
        if (valid) {
            Shipment shipment = shipmentService.updateStatus(shipmentId, ShipmentStatus.DELIVERED);
            response.put("message", "Code verified. Container released.");
            response.put("shipment", shipment);
        } else {
            response.put("message", "Invalid or expired code");
        }
        
        return ResponseEntity.ok(response);
    }
    
    @GetMapping("/payments")
    public ResponseEntity<?> getPaymentHistory(@RequestParam String driverId) {
        Driver driver = driverRepository.findByDriverId(driverId).orElse(null);
        if (driver == null) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Driver not found"));
        }

        List<DriverPaymentHistoryResponse> rows = shipmentService.getDriverShipments(driverId).stream()
                .filter(Shipment::isPaymentConfirmed)
                .map(shipment -> new DriverPaymentHistoryResponse(
                        driver.getDriverId(),
                        shipment.getShipmentId(),
                        DRIVER_EARNING_PER_SHIPMENT,
                        shipment.getAssignedAt() != null
                                ? shipment.getAssignedAt()
                                : (shipment.getUpdatedAt() != null ? shipment.getUpdatedAt() : shipment.getCreatedAt()),
                        shipment.getAssignedByAdminName() != null && !shipment.getAssignedByAdminName().isBlank()
                                ? shipment.getAssignedByAdminName()
                                : "-"
                ))
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Driver payments retrieved", rows));
    }

    @GetMapping("/earnings")
    public ResponseEntity<?> getTotalEarned(@RequestParam String driverId) {
        Driver driver = driverRepository.findByDriverId(driverId).orElse(null);
        if (driver == null) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Driver not found"));
        }

        Map<String, Object> response = new HashMap<>();
        response.put("driverId", driverId);
        response.put("totalEarned", driver.getTotalEarned());
        response.put("monthlyPay", driver.getMonthlyPay());
        response.put("allowance", driver.getAllowance());
        response.put("currentPeriodTotalPay", driver.getCurrentPeriodTotalPay());
        response.put("currentPeriodAssignedDays", driver.getCurrentPeriodAssignedDays());
        response.put("paymentMonth", driver.getPaymentMonth());
        response.put("paymentYear", driver.getPaymentYear());
        response.put("earningsUpdatedAt", driver.getEarningsUpdatedAt());
        return ResponseEntity.ok(ApiResponse.success("Driver earnings retrieved", response));
    }

    private LocalDateTime parseEstimatedArrival(String value) {
        String trimmed = value == null ? "" : value.trim();
        if (trimmed.isEmpty()) {
            return null;
        }

        List<DateTimeFormatter> formats = List.of(
                DateTimeFormatter.ISO_DATE_TIME,
                DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm"),
                DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss"),
                DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")
        );

        for (DateTimeFormatter format : formats) {
            try {
                return LocalDateTime.parse(trimmed, format);
            } catch (DateTimeParseException ignored) {
                // Try next format.
            }
        }
        return null;
    }
}


