package com.portlink.backend.dto;

import com.portlink.backend.model.ShipmentStatus;
import lombok.Data;

@Data
public class StatusUpdateRequest {
    private ShipmentStatus status;
}
