package com.portlink.backend.dto;

import lombok.Data;

@Data
public class LocationUpdateRequest {
    private String shipmentId;
    private Double latitude;
    private Double longitude;
    private String address;
}
