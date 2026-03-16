package com.portlink.backend.controller;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.portlink.backend.dto.ApiResponse;
import com.portlink.backend.dto.ShipmentRequest;
import com.portlink.backend.dto.ShipmentResponse;
import com.portlink.backend.model.Driver;
import com.portlink.backend.model.Payment;
import com.portlink.backend.model.Shipment;
import com.portlink.backend.model.Truck;
import com.portlink.backend.model.User;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.TruckRepository;
import com.portlink.backend.repository.UserRepository;
import com.portlink.backend.service.PaymentService;
import com.portlink.backend.service.ShipmentService;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/customer")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class CustomerController {
    
    private final ShipmentService shipmentService;
    private final PaymentService paymentService;
    private final UserRepository userRepository;
    private final DriverRepository driverRepository;
    private final TruckRepository truckRepository;
    
    @PostMapping("/shipments")
    public ResponseEntity<?> createShipment(@RequestBody ShipmentRequest shipmentRequest, 
                                           Authentication authentication) {
        String customerId = resolveCustomerId(authentication);

        Shipment shipment = new Shipment();
        shipment.setContainerNumber(shipmentRequest.getContainerNumber());
        shipment.setShipper(shipmentRequest.getShipper());
        shipment.setOriginPort(shipmentRequest.getOriginPort());
        shipment.setDestinationPort(shipmentRequest.getDestinationPort());
        shipment.setDistance(shipmentRequest.getDistance());
        shipment.setEstimatedArrival(shipmentRequest.getEstimatedArrival());

        Shipment created = shipmentService.createShipment(shipment, customerId);
        return ResponseEntity.ok(ApiResponse.success("Shipment booked successfully", created));
    }
    
    @PostMapping("/shipments/{shipmentId}/pay")
    public ResponseEntity<?> makePayment(@PathVariable String shipmentId,
                                        @RequestParam String phoneNumber,
                                        Authentication authentication) throws Exception {
        Shipment shipment = shipmentService.getShipmentDetails(shipmentId);
        Payment payment = paymentService.initiatePayment(
            shipmentId,
            resolveCustomerId(authentication),
            shipment.getCost(),
            phoneNumber
        );
        return ResponseEntity.ok(ApiResponse.success("Payment initiated", payment));
    }
    
    @GetMapping("/shipments")
    public ResponseEntity<?> getMyShipments(Authentication authentication) {
        List<Shipment> shipments = shipmentService.getCustomerShipments(
            resolveCustomerId(authentication)
        );
        List<ShipmentResponse> responses = shipments.stream()
                .map(this::mapToResponse)
                .toList();
        return ResponseEntity.ok(ApiResponse.success("Shipments retrieved", responses));
    }
    
    @GetMapping("/shipments/{shipmentId}/track")
    public ResponseEntity<?> trackShipment(@PathVariable String shipmentId) {
        Shipment shipment = shipmentService.getShipmentDetails(shipmentId);
        ShipmentResponse response = mapToResponse(shipment);
        return ResponseEntity.ok(ApiResponse.success("Tracking retrieved", response));
    }

    private String resolveCustomerId(Authentication authentication) {
        if (authentication == null) {
            throw new IllegalStateException("Unauthenticated request");
        }

        Object credentials = authentication.getCredentials();
        if (credentials instanceof String userId && !userId.isBlank()) {
            return userId;
        }

        String username = authentication.getName();
        User user = userRepository.findByUsername(username)
            .orElseThrow(() -> new IllegalStateException("Authenticated user not found"));
        return user.getUserId();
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
}
