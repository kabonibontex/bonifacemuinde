package com.portlink.backend.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import java.time.LocalDateTime;

@Data
@Document(collection = "shipments")
public class Shipment {
    @Id
    private String id;
    
    private String shipmentId;
    private String containerNumber;
    private String shipper;
    private String originPort;
    private String destinationPort;
    private String customerId;
    private String driverId;
    private String truckId;
    private String assignedByAdminName;
    private LocalDateTime assignedAt;
    private ShipmentStatus status;
    private double distance;
    private double cost;
    private LocalDateTime estimatedArrival;
    private LocalDateTime actualArrival;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private Location currentLocation;
    private boolean paymentConfirmed;
    private String unlockCode;
    private LocalDateTime unlockCodeGeneratedAt;
    private LocalDateTime checkedOutAt;
    private String checkoutComment;
}
