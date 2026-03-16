package com.portlink.backend.dto;

import com.portlink.backend.model.Location;
import com.portlink.backend.model.ShipmentStatus;
import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ShipmentResponse {
    private String shipmentId;
    private String containerNumber;
    private String shipper;
    private String originPort;
    private String destinationPort;
    private String customerId;
    private String driverId;
    private String truckId;
    private String driverName;
    private String driverPhoneNumber;
    private String truckPlateNumber;
    private String truckOwnerCompany;
    private String driverLicenseNumber;
    private String customerName;
    private String customerPhoneNumber;
    private ShipmentStatus status;
    private double distance;
    private double cost;
    private LocalDateTime estimatedArrival;
    private LocalDateTime actualArrival;
    private LocalDateTime createdAt;
    private Location currentLocation;
    private boolean paymentConfirmed;
    private String unlockCode;
}
