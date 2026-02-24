package com.portlink.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@AllArgsConstructor
public class AdminAssignedShipmentResponse {
    private String driverName;
    private String driverId;
    private String phoneNumber;
    private String plateNumber;
    private String shipmentId;
    private String containerNumber;
    private String status;
    private LocalDateTime assignedAt;
}
