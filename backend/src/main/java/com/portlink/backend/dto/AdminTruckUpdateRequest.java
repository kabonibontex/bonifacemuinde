package com.portlink.backend.dto;

import lombok.Data;

@Data
public class AdminTruckUpdateRequest {
    private String adminPassword;
    private String plateNumber;
    private String capacity;
    private String ownerCompany;
}
