package com.portlink.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

@Data
@AllArgsConstructor
public class AdminShipmentManagementResponse {
    private String shipmentId;
    private String plateNumber;
    private String driverName;
    private String containerNumber;
    private String payment;
}

