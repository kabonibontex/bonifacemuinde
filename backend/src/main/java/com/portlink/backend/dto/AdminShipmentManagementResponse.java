package com.portlink.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

@Data
@AllArgsConstructor
public class AdminShipmentManagementResponse {
    private String shipmentId;
    private String customerName;
    private String plateNumber;
    private String driverName;
    private String assignmentStatus;
    private String containerNumber;
    private String shipmentStatus;
    private String payment;
    private java.time.LocalDateTime createdAt;
}
