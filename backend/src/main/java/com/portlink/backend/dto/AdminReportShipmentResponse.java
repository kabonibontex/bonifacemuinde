package com.portlink.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@AllArgsConstructor
public class AdminReportShipmentResponse {
    private String shipmentId;
    private String customerName;
    private String customerPhoneNumber;
    private String containerNumber;
    private String originPort;
    private String destinationPort;
    private String status;
    private String paymentStatus;
    private String driverName;
    private String truckPlateNumber;
    private double amount;
    private LocalDateTime createdAt;
    private LocalDateTime deliveredAt;
}
