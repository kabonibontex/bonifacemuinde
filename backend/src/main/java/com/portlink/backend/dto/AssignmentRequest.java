package com.portlink.backend.dto;

import lombok.Data;

@Data
public class AssignmentRequest {
    private String shipmentId;
    private String driverId;
    private String truckId;
}
