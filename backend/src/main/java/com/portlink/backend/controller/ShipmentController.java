package com.portlink.backend.controller;

import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.dto.ApiResponse;
import com.portlink.backend.dto.AssignmentRequest;
import com.portlink.backend.dto.ShipmentRequest;
import com.portlink.backend.dto.ShipmentResponse;
import com.portlink.backend.dto.StatusUpdateRequest;
import com.portlink.backend.dto.UnlockCodeResponse;
import com.portlink.backend.model.Shipment;
import com.portlink.backend.model.ShipmentStatus;
import com.portlink.backend.model.Driver;
import com.portlink.backend.model.Truck;
import com.portlink.backend.model.Admin;
import com.portlink.backend.model.User;
import com.portlink.backend.repository.AdminRepository;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.ShipmentRepository;
import com.portlink.backend.repository.TruckRepository;
import com.portlink.backend.repository.UserRepository;
import com.portlink.backend.service.ShipmentService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/shipments")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class ShipmentController {

    private final ShipmentService shipmentService;
    private final ShipmentRepository shipmentRepository;
    private final DriverRepository driverRepository;
    private final TruckRepository truckRepository;
    private final AdminRepository adminRepository;
    private final UserRepository userRepository;

    @PostMapping
    public ResponseEntity<?> createShipment(@Valid @RequestBody ShipmentRequest request,
                                           Authentication authentication) {
        String customerId = (String) authentication.getCredentials();
        
        Shipment shipment = new Shipment();
        shipment.setContainerNumber(request.getContainerNumber());
        shipment.setShipper(request.getShipper());
        shipment.setOriginPort(request.getOriginPort());
        shipment.setDestinationPort(request.getDestinationPort());
        shipment.setDistance(request.getDistance());
        shipment.setEstimatedArrival(request.getEstimatedArrival());
        
        Shipment created = shipmentService.createShipment(shipment, customerId);
        
        ShipmentResponse response = mapToResponse(created);
        return ResponseEntity.ok(ApiResponse.success("Shipment created successfully", response));
    }

    @GetMapping("/{shipmentId}")
    public ResponseEntity<?> getShipment(@PathVariable String shipmentId) {
        Shipment shipment = shipmentService.getShipmentDetails(shipmentId);
        ShipmentResponse response = mapToResponse(shipment);
        return ResponseEntity.ok(ApiResponse.success("Shipment retrieved", response));
    }

    @GetMapping("/customer")
    public ResponseEntity<?> getCustomerShipments(Authentication authentication) {
        String customerId = (String) authentication.getCredentials();
        List<Shipment> shipments = shipmentService.getCustomerShipments(customerId);
        List<ShipmentResponse> responses = shipments.stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
        return ResponseEntity.ok(ApiResponse.success("Shipments retrieved", responses));
    }

    @GetMapping("/driver/{driverId}")
    public ResponseEntity<?> getDriverShipments(@PathVariable String driverId) {
        List<Shipment> shipments = shipmentService.getDriverShipments(driverId);
        List<ShipmentResponse> responses = shipments.stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
        return ResponseEntity.ok(ApiResponse.success("Driver shipments retrieved", responses));
    }

    @PutMapping("/{shipmentId}/status")
    public ResponseEntity<?> updateStatus(@PathVariable String shipmentId,
                                         @Valid @RequestBody StatusUpdateRequest request) {
        try {
            Shipment shipment = shipmentService.updateStatus(shipmentId, request.getStatus());
            ShipmentResponse response = mapToResponse(shipment);
            return ResponseEntity.ok(ApiResponse.success("Status updated", response));
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }
    }

    @PostMapping("/{shipmentId}/assign")
    public ResponseEntity<?> assignDriver(@PathVariable String shipmentId,
                                         @Valid @RequestBody AssignmentRequest request,
                                         Authentication authentication) {
        try {
            Shipment shipment = shipmentService.assignDriver(
                shipmentId,
                request.getDriverId(),
                request.getTruckId()
            );
            shipment.setAssignedByAdminName(resolveAssignedByAdminName(authentication));
            if (shipment.getAssignedAt() == null) {
                shipment.setAssignedAt(TimeUtil.now());
            }
            shipment = shipmentRepository.save(shipment);
            ShipmentResponse response = mapToResponse(shipment);
            return ResponseEntity.ok(ApiResponse.success("Driver assigned successfully", response));
        } catch (IllegalStateException ex) {
            return ResponseEntity.badRequest().body(ApiResponse.error(ex.getMessage()));
        }
    }

    @PostMapping("/{shipmentId}/generate-code")
    public ResponseEntity<?> generateUnlockCode(@PathVariable String shipmentId,
                                               Authentication authentication) {
        String adminName = resolveAssignedByAdminName(authentication);
        String code = shipmentService.generateUnlockCode(shipmentId, adminName);
        
        UnlockCodeResponse response = new UnlockCodeResponse();
        response.setShipmentId(shipmentId);
        response.setCode(code);
        response.setMessage("Unlock code generated successfully");
        
        return ResponseEntity.ok(ApiResponse.success("Code generated", response));
    }

    @PostMapping("/{shipmentId}/confirm-payment")
    public ResponseEntity<?> confirmPayment(@PathVariable String shipmentId) {
        boolean confirmed = shipmentService.confirmPayment(shipmentId, null);
        return ResponseEntity.ok(ApiResponse.success("Payment confirmation status", confirmed));
    }

    @GetMapping("/track/{shipmentId}")
    public ResponseEntity<?> trackShipment(@PathVariable String shipmentId) {
        Shipment shipment = shipmentService.getShipmentDetails(shipmentId);
        
        Map<String, Object> trackingInfo = new java.util.HashMap<>();
        trackingInfo.put("shipmentId", shipment.getShipmentId());
        trackingInfo.put("status", shipment.getStatus());
        trackingInfo.put("currentLocation", shipment.getCurrentLocation());
        trackingInfo.put("estimatedArrival", shipment.getEstimatedArrival());
        trackingInfo.put("driverId", shipment.getDriverId());
        trackingInfo.put("truckId", shipment.getTruckId());
        
        return ResponseEntity.ok(ApiResponse.success("Tracking info retrieved", trackingInfo));
    }

    @GetMapping("/status/{status}")
    public ResponseEntity<?> getShipmentsByStatus(@PathVariable ShipmentStatus status) {
        List<Shipment> shipments = shipmentRepository.findByStatus(status);
        List<ShipmentResponse> responses = shipments.stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
        return ResponseEntity.ok(ApiResponse.success("Shipments by status", responses));
    }

    private ShipmentResponse mapToResponse(Shipment shipment) {
        ShipmentResponse response = new ShipmentResponse();
        response.setShipmentId(shipment.getShipmentId());
        response.setContainerNumber(shipment.getContainerNumber());
        response.setShipper(shipment.getShipper());
        response.setOriginPort(shipment.getOriginPort());
        response.setDestinationPort(shipment.getDestinationPort());
        response.setCustomerId(shipment.getCustomerId());
        response.setDriverId(shipment.getDriverId());
        response.setTruckId(shipment.getTruckId());
        Driver driver = resolveDriverForShipment(shipment);
        if (driver != null) {
            response.setDriverName(driver.getName());
            response.setDriverPhoneNumber(driver.getPhoneNumber());
            response.setDriverLicenseNumber(driver.getLicenseNumber());
        }
        if (shipment.getTruckId() != null && !shipment.getTruckId().isBlank()) {
            Truck truck = truckRepository.findByTruckId(shipment.getTruckId()).orElse(null);
            if (truck != null) {
                response.setTruckPlateNumber(truck.getPlateNumber());
                response.setTruckOwnerCompany(truck.getOwnerCompany());
            }
        }
        if (shipment.getCustomerId() != null && !shipment.getCustomerId().isBlank()) {
            User customer = userRepository.findByUserId(shipment.getCustomerId()).orElse(null);
            if (customer != null) {
                response.setCustomerName(customer.getFullName());
                response.setCustomerPhoneNumber(customer.getPhoneNumber());
            }
        }
        response.setStatus(shipment.getStatus());
        response.setDistance(shipment.getDistance());
        response.setCost(shipment.getCost());
        response.setEstimatedArrival(shipment.getEstimatedArrival());
        response.setActualArrival(shipment.getActualArrival());
        response.setCreatedAt(shipment.getCreatedAt());
        response.setCurrentLocation(shipment.getCurrentLocation());
        response.setPaymentConfirmed(shipment.isPaymentConfirmed());
        response.setUnlockCode(shipment.getUnlockCode());
        return response;
    }

    private Driver resolveDriverForShipment(Shipment shipment) {
        if (shipment == null || shipment.getDriverId() == null || shipment.getDriverId().isBlank()) {
            return null;
        }
        String assigned = shipment.getDriverId().trim();
        Driver byDriverId = driverRepository.findByDriverId(assigned).orElse(null);
        if (byDriverId != null) {
            return byDriverId;
        }
        Driver byUsername = driverRepository.findByUsername(assigned).orElse(null);
        if (byUsername != null) {
            return byUsername;
        }
        return driverRepository.findAll().stream()
                .filter(d -> d.getName() != null && d.getName().trim().equalsIgnoreCase(assigned))
                .findFirst()
                .orElse(null);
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
}

