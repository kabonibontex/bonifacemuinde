package com.portlink.backend.dto;

import lombok.Data;

@Data
public class AdminShipmentReassignRequest {
    private String adminPassword;
    private String driverId;
    private String truckId;
}

