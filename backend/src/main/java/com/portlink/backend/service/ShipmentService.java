package com.portlink.backend.service;

import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.*;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.*;
import com.portlink.backend.util.TimeUtil;
import lombok.RequiredArgsConstructor;
import com.portlink.backend.util.TimeUtil;
import org.springframework.stereotype.Service;
import com.portlink.backend.util.TimeUtil;
import java.time.LocalDate;
import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import com.portlink.backend.util.TimeUtil;
import java.util.List;
import com.portlink.backend.util.TimeUtil;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ShipmentService {
    
    private final ShipmentRepository shipmentRepository;
    private final DriverRepository driverRepository;
    private final TruckRepository truckRepository;
    private final PaymentRepository paymentRepository;
    private final UserRepository userRepository;
    private final UnlockCodeService unlockCodeService;
    private static final double DRIVER_DAILY_ALLOWANCE = 1000.0;
    
    public Shipment createShipment(Shipment shipment, String customerId) {
        shipment.setShipmentId("SHIP-" + UUID.randomUUID().toString().substring(0, 8));
        shipment.setCustomerId(customerId);
        shipment.setStatus(ShipmentStatus.PENDING);
        shipment.setPaymentConfirmed(false);
        shipment.setCreatedAt(TimeUtil.now());
        shipment.setUpdatedAt(TimeUtil.now());
        
        // Calculate cost based on distance
        shipment.setCost(calculateShippingCost(shipment.getDistance()));
        
        return shipmentRepository.save(shipment);
    }
    
    private double calculateShippingCost(double distance) {
        double ratePerKm = 100.0; // Example rate
        return distance * ratePerKm;
    }
    
    public Shipment assignDriver(String shipmentId, String driverId, String truckId) {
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
                || shipmentRepository.findByDriverId(driverId).stream()
                    .anyMatch(s -> s.getStatus() != ShipmentStatus.DELIVERED && s.getStatus() != ShipmentStatus.CANCELLED)) {
            throw new IllegalStateException("Driver is already assigned");
        }

        Truck truck = truckRepository.findByTruckId(truckId).orElse(null);
        if (truck == null) {
            throw new IllegalStateException("Truck not found");
        }
        if (truck.getStatus() != TruckStatus.AVAILABLE
                || (truck.getCurrentShipmentId() != null && !truck.getCurrentShipmentId().isBlank())
                || (truck.getCurrentDriverId() != null && !truck.getCurrentDriverId().isBlank())
                || shipmentRepository.findByTruckId(truckId).stream()
                    .anyMatch(s -> s.getStatus() != ShipmentStatus.DELIVERED && s.getStatus() != ShipmentStatus.CANCELLED)) {
            throw new IllegalStateException("Truck is already assigned");
        }

        shipment.setDriverId(driverId);
        shipment.setTruckId(truckId);
        shipment.setAssignedAt(TimeUtil.now());
        shipment.setUpdatedAt(TimeUtil.now());
        shipment = shipmentRepository.save(shipment);

        driver.setStatus(DriverStatus.ON_TRIP);
        driver.setAssignedTruckId(truckId);
        refreshDriverAllowance(driver);
        driverRepository.save(driver);

        truck.setStatus(TruckStatus.ASSIGNED);
        truck.setCurrentDriverId(driverId);
        truck.setCurrentShipmentId(shipmentId);
        truckRepository.save(truck);

        return shipment;
    }
    
    public Shipment updateStatus(String shipmentId, ShipmentStatus status) {
        Shipment shipment = shipmentRepository.findByShipmentId(shipmentId);
        if (shipment == null) {
            throw new IllegalStateException("Shipment not found");
        }
        
        if (status == ShipmentStatus.DELIVERED) {
            if (shipment.getStatus() != ShipmentStatus.IN_TRANSIT || !shipment.isPaymentConfirmed()) {
                throw new IllegalStateException(
                        "Status can be updated to DELIVERED only when current status is IN_TRANSIT and payment is confirmed"
                );
            }
            shipment.setActualArrival(TimeUtil.now());
            releaseAssignedDriverAndTruck(shipment);
        }
        
        shipment.setStatus(status);
        shipment.setUpdatedAt(TimeUtil.now());
        return shipmentRepository.save(shipment);
    }
    
    public String generateUnlockCode(String shipmentId, String adminName) {
        Shipment shipment = shipmentRepository.findByShipmentId(shipmentId);
        
        if (!shipment.isPaymentConfirmed()) {
            throw new RuntimeException("Payment not confirmed for this shipment");
        }

        String customerName = userRepository.findByUserId(shipment.getCustomerId())
                .map(user -> user.getFullName() != null && !user.getFullName().isBlank()
                        ? user.getFullName()
                        : user.getUsername())
                .orElse("Unknown Customer");
        
        String unlockCode = unlockCodeService.generateUnlockCode(shipmentId, adminName, customerName);
        shipment.setUnlockCode(unlockCode);
        shipment.setUnlockCodeGeneratedAt(TimeUtil.now());
        shipmentRepository.save(shipment);
        
        return unlockCode;
    }
    
    public boolean confirmPayment(String shipmentId, String paymentId) {
        Shipment shipment = shipmentRepository.findByShipmentId(shipmentId);
        Payment payment = paymentRepository.findByShipmentIdOrderByPaymentDateDesc(shipmentId).stream()
                .filter(p -> p.getStatus() == PaymentStatus.COMPLETED)
                .findFirst()
                .orElse(null);
        
        if (payment != null && payment.getStatus() == PaymentStatus.COMPLETED) {
            shipment.setPaymentConfirmed(true);
            shipmentRepository.save(shipment);
            return true;
        }
        return false;
    }
    
    public List<Shipment> getCustomerShipments(String customerId) {
        return shipmentRepository.findByCustomerId(customerId);
    }
    
    public List<Shipment> getDriverShipments(String driverId) {
        if (driverId == null || driverId.isBlank()) {
            return List.of();
        }

        List<Shipment> directMatches = shipmentRepository.findByDriverId(driverId);
        if (!directMatches.isEmpty()) {
            return directMatches;
        }

        String requested = normalize(driverId);
        String legacyId = normalize(toLegacyDriverId(driverId));
        Driver driver = driverRepository.findByDriverId(driverId).orElse(null);
        String username = driver != null ? normalize(driver.getUsername()) : null;
        String fullName = driver != null ? normalize(driver.getName()) : null;

        return shipmentRepository.findAll().stream()
                .filter(shipment -> {
                    String assigned = normalize(shipment.getDriverId());
                    if (assigned == null) {
                        return false;
                    }
                    if (assigned.equalsIgnoreCase(requested)) {
                        return true;
                    }
                    if (legacyId != null && assigned.equalsIgnoreCase(legacyId)) {
                        return true;
                    }
                    if (username != null && assigned.equalsIgnoreCase(username)) {
                        return true;
                    }
                    return fullName != null && assigned.equalsIgnoreCase(fullName);
                })
                .toList();
    }
    
    public Shipment getShipmentDetails(String shipmentId) {
        return shipmentRepository.findByShipmentId(shipmentId);
    }

    private void releaseAssignedDriverAndTruck(Shipment shipment) {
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
    }

    private String toLegacyDriverId(String driverId) {
        if (driverId == null || driverId.isBlank()) {
            return null;
        }
        if (driverId.startsWith("DRV-")) {
            return "USR-" + driverId.substring(4);
        }
        if (driverId.startsWith("USR-")) {
            return "DRV-" + driverId.substring(4);
        }
        return null;
    }

    private String normalize(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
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


